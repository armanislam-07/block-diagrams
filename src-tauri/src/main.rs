#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod export;
mod project;
use serde_json::{json, Value};
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{
    menu::{MenuBuilder, SubmenuBuilder},
    Emitter, Manager,
};
type Document = Mutex<Option<PathBuf>>;
fn atomic(path: &Path, text: impl AsRef<[u8]>) -> io::Result<()> {
    let mut tmp = tempfile::NamedTempFile::new_in(path.parent().unwrap())?;
    tmp.write_all(text.as_ref())?;
    tmp.as_file().sync_all()?;
    tmp.persist(path)?;
    Ok(())
}
fn changed(path: &Path, base: &str) -> bool {
    fs::read_to_string(path).as_deref().ok() != Some(base)
}
#[tauri::command]
async fn file(
    window: tauri::Window,
    app: tauri::AppHandle,
    op: String,
    data: Value,
) -> Result<Value, String> {
    let state = app.state::<Document>();
    let mut current = state.lock().unwrap();
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    let run = || -> io::Result<Value> {
        fs::create_dir_all(&dir)?;
        let keys = dir.join("keybindings.json");
        let history = dir.join("recent.json");
        let recent = || {
            serde_json::from_str::<Vec<PathBuf>>(&fs::read_to_string(&history).unwrap_or_default())
                .unwrap_or_default()
        };
        let draft = dir.join("recovery.json");
        let dialog = || rfd::FileDialog::new().add_filter("D2", &["d2"]);
        let base = data["base"].as_str().unwrap_or_default();
        match op.as_str() {
            "export" => return export::output(current.as_deref(), &data),
            "confirmQuit" => {
                let choice = rfd::MessageDialog::new()
                    .set_parent(&window)
                    .set_title("Block Diagrams")
                    .set_description(
                        "Save changes before quitting? Choose No to discard unsaved changes.",
                    )
                    .set_buttons(rfd::MessageButtons::YesNoCancel)
                    .show();
                return Ok(json!(match choice {
                    rfd::MessageDialogResult::Yes => "save",
                    rfd::MessageDialogResult::No => "discard",
                    _ => "cancel",
                }));
            }
            "confirm" => {
                return Ok(json!(
                    rfd::MessageDialog::new()
                        .set_title("Block Diagrams")
                        .set_description(data.as_str().unwrap_or_default())
                        .set_buttons(rfd::MessageButtons::YesNo)
                        .show()
                        == rfd::MessageDialogResult::Yes
                ))
            }
            "init" => {
                if !keys.exists() {
                    atomic(&keys,"{\n  \"new\": \"Mod+n\", \"open\": \"Mod+o\", \"save\": \"Mod+s\", \"saveAs\": \"Mod+Shift+s\"\n}")?;
                }
                if draft.exists() {
                    let d: Value = serde_json::from_str(&fs::read_to_string(draft)?)?;
                    *current = d["path"].as_str().map(PathBuf::from);
                    return Ok(d);
                }
            }
            "recent" => {
                return Ok(json!(recent()
                    .into_iter()
                    .filter(|p| p.is_file())
                    .collect::<Vec<_>>()))
            }
            "remember" => {
                if let Some(path) = current.as_ref() {
                    let mut list = recent();
                    list.retain(|p| p != path && p.is_file());
                    list.insert(0, path.clone());
                    list.truncate(20);
                    atomic(&history, serde_json::to_string(&list)?)?;
                }
            }
            "editKeys" => {
                #[cfg(target_os = "macos")]
                std::process::Command::new("open")
                    .args(["-a", "TextEdit"])
                    .arg(keys)
                    .spawn()?;
                #[cfg(windows)]
                std::process::Command::new("notepad.exe")
                    .arg(keys)
                    .spawn()?;
            }
            "keys" => return Ok(json!([keys, fs::read_to_string(&keys)?])),
            "draft" => atomic(
                &draft,
                json!({"path":*current,"base":base,"text":data["text"]}).to_string(),
            )?,
            "clear" => {
                if draft.exists() {
                    fs::remove_file(draft)?;
                }
            }
            "deleteDiagram" => {
                let path = current
                    .as_ref()
                    .ok_or_else(|| io::Error::other("No saved diagram"))?;
                if path.to_str() != data["path"].as_str() {
                    return Err(io::Error::other("Diagram changed. Try again."));
                }
                let bin = if cfg!(windows) {
                    "Recycle Bin"
                } else {
                    "Trash"
                };
                let confirmed = rfd::MessageDialog::new()
                    .set_parent(&window)
                    .set_title("Delete Diagram")
                    .set_description(format!(
                        "Move this diagram to the {bin}?\n\n{}",
                        path.display()
                    ))
                    .set_buttons(rfd::MessageButtons::YesNo)
                    .show();
                if confirmed != rfd::MessageDialogResult::Yes {
                    return Ok(Value::Null);
                }
                return project::delete(
                    &mut current,
                    base,
                    data["project"] == true,
                    project::recycle,
                );
            }
            "renameDiagram" => {
                return project::rename(
                    &mut current,
                    base,
                    data["name"].as_str().unwrap_or_default(),
                )
            }
            "openProject" | "addDiagram" | "switchDiagram" => {
                return project::open(&op, &mut current, data.as_str())
            }
            "new" => *current = None,
            "openRecent" | "open" | "reload" => {
                let path = if op == "open" {
                    dialog().pick_file()
                } else if op == "openRecent" {
                    recent()
                        .into_iter()
                        .find(|p| p.to_str() == data.as_str() && p.is_file())
                        .map(Some)
                        .ok_or_else(|| io::Error::other("Recent file unavailable"))?
                } else {
                    current.clone()
                };
                if let Some(p) = path {
                    let text = fs::read_to_string(&p)?;
                    *current = Some(p);
                    return Ok(json!({"path":*current,"base":text,"text":text}));
                }
            }
            "check" => return Ok(json!(current.as_ref().is_some_and(|p| changed(p, base)))),
            "save" | "saveAs" | "overwrite" => {
                let path = if current.is_none() || op == "saveAs" {
                    dialog().set_file_name("diagram.d2").save_file()
                } else {
                    current.clone()
                };
                if let Some(p) = path {
                    if current.as_ref() == Some(&p) && op != "overwrite" && changed(&p, base) {
                        return Err(io::Error::other("Disk conflict"));
                    }
                    atomic(&p, data["text"].as_str().unwrap_or_default())?;
                    *current = Some(p);
                    return Ok(json!(*current));
                }
            }
            "quit" => app.exit(0),
            _ => return Err(io::Error::other("Unknown operation")),
        }
        Ok(Value::Null)
    };
    let mut run = run;
    run().map_err(|e| e.to_string())
}
#[tauri::command]
async fn font_families() -> Result<Vec<String>, String> {
    font_kit::source::SystemSource::new()
        .all_families()
        .map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .manage(Document::default())
        .menu(|app| {
            let appmenu = SubmenuBuilder::new(app, "Block Diagrams")
                .text("quit", "Quit Block Diagrams")
                .build()?;
            let file = SubmenuBuilder::new(app, "File")
                .text("new", "New")
                .text("open", "Open…")
                .text("openProject", "Open Project…")
                .text("addDiagram", "Add Diagram…")
                .text("deleteDiagram", "Delete Diagram…")
                .text("renameDiagram", "Rename Diagram…")
                .text("previousDiagram", "Previous Diagram")
                .text("nextDiagram", "Next Diagram")
                .text("save", "Save")
                .text("saveAs", "Save As…")
                .separator()
                .text("export", "Export…")
                .text("copyPNG", "Copy PNG")
                .build()?;
            let navigation = SubmenuBuilder::new(app, "View")
                .text("palette", "Command Palette")
                .text("recent", "Recent Files")
                .text("editor", "Focus Editor")
                .text("preview", "Focus Preview")
                .text("fit", "Fit Diagram")
                .text("zoomIn", "Zoom In")
                .text("zoomOut", "Zoom Out")
                .text("layout", "Cycle Layout")
                .text("editKeys", "Open Keybindings")
                .build()?;
            let draw = SubmenuBuilder::new(app, "Draw")
                .text("select", "Select and Move")
                .text("properties", "Toggle Properties")
                .text("copyStyle", "Copy Style")
                .text("pasteStyle", "Paste Style")
                .text("rect", "Rectangle")
                .text("diamond", "Diamond")
                .text("oval", "Ellipse")
                .text("databaseTool", "Database")
                .text("textTool", "Text")
                .text("connect", "Connect")
                .separator()
                .text("rename", "Rename Block")
                .text("unpin", "Auto Position")
                .text("remove", "Delete Block")
                .text("snap", "Toggle Grid Snapping")
                .text("browse", "Browse")
                .build()?;
            let edit = SubmenuBuilder::new(app, "Edit")
                .undo()
                .redo()
                .separator()
                .cut()
                .copy()
                .paste()
                .select_all()
                .separator()
                .text("vim", "Toggle Vim Mode")
                .text("comment", "Toggle Line Comment")
                .text("complete", "Complete Node Name")
                .separator()
                .text("block", "Insert Block")
                .text("connection", "Insert Connection")
                .text("container", "Insert Container")
                .text("directionalSection", "Insert Directional Section")
                .text("decision", "Insert Decision")
                .text("loop", "Insert State Machine Loop")
                .text("database", "Insert Database")
                .build()?;
            MenuBuilder::new(app)
                .items(&[&appmenu, &file, &edit, &navigation, &draw])
                .build()
        })
        .on_menu_event(|app, event| {
            let _ = app.emit("command", event.id().as_ref());
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.emit("command", "quit");
            }
        })
        .invoke_handler(tauri::generate_handler![file, font_families])
        .run(tauri::generate_context!())
        .expect("Application failed");
}
#[test]
fn disk_changes() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("test.d2");
    atomic(&p, "a\r\n").unwrap();
    assert!(!changed(&p, "a\r\n"));
    atomic(&p, "b").unwrap();
    assert!(changed(&p, "a\r\n"));
    fs::remove_file(&p).unwrap();
    assert!(changed(&p, "b"));
}
