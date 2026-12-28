use serde_json::{json, Value};
use std::{
    fs, io,
    path::{Path, PathBuf},
};

fn diagram(path: &Path) -> bool {
    path.extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("d2"))
}

fn diagrams(folder: &Path) -> io::Result<Vec<PathBuf>> {
    let mut paths = Vec::new();
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        if diagram(&entry.path()) && entry.file_type()?.is_file() {
            paths.push(entry.path());
        }
    }
    paths.sort();
    Ok(paths)
}

fn create(folder: &Path, path: &Path) -> io::Result<()> {
    if path.parent() != Some(folder) || !diagram(path) {
        return Err(io::Error::other(
            "Choose a new .d2 file in the project folder",
        ));
    }
    fs::File::create_new(path)?;
    Ok(())
}

pub fn open(op: &str, current: &mut Option<PathBuf>, target: Option<&str>) -> io::Result<Value> {
    let folder = if op == "openProject" {
        let Some(folder) = rfd::FileDialog::new().pick_folder() else {
            return Ok(Value::Null);
        };
        folder
    } else {
        current
            .as_deref()
            .and_then(Path::parent)
            .ok_or_else(|| io::Error::other("Open a project first"))?
            .to_owned()
    };
    let mut paths = diagrams(&folder)?;
    let path = if op == "addDiagram" || (op == "openProject" && paths.is_empty()) {
        let Some(mut path) = rfd::FileDialog::new()
            .set_directory(&folder)
            .add_filter("D2", &["d2"])
            .set_file_name("Diagram.d2")
            .save_file()
        else {
            return Ok(Value::Null);
        };
        if path.extension().is_none() {
            path.set_extension("d2");
        }
        create(&folder, &path)?;
        paths.push(path.clone());
        paths.sort();
        path
    } else if op == "openProject" {
        paths[0].clone()
    } else {
        paths
            .iter()
            .find(|p| p.to_str() == target)
            .cloned()
            .ok_or_else(|| {
                io::Error::other("Diagram unavailable. Reopen the project to refresh tabs.")
            })?
    };
    let text = fs::read_to_string(&path)?;
    let result = document(&path, &text, &paths);
    *current = Some(path);
    Ok(result)
}

fn document(path: &Path, text: &str, paths: &[PathBuf]) -> Value {
    let folder = path.parent().unwrap();
    let tabs = paths
        .iter()
        .map(|p| json!({"path":p,"name":p.file_stem().and_then(|s| s.to_str())}))
        .collect::<Vec<_>>();
    json!({"path":path,"base":text,"text":text,"project":{"name":folder.file_name().and_then(|s| s.to_str()),"tabs":tabs}})
}

#[test]
fn project_tabs() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let a = root.join("A.d2");
    let b = root.join("B.D2");
    fs::write(&a, "A\r\n").unwrap();
    assert!(create(root, &a).is_err());
    assert!(create(root, &root.join("bad.txt")).is_err());
    assert!(create(root, &root.join("../outside.d2")).is_err());
    fs::create_dir(root.join("nested.d2")).unwrap();
    fs::write(root.join("notes.txt"), "").unwrap();
    create(root, &b).unwrap();
    let mut current = Some(b);
    let doc = open("switchDiagram", &mut current, a.to_str()).unwrap();
    assert_eq!(doc["text"], "A\r\n");
    assert_eq!(doc["project"]["tabs"].as_array().unwrap().len(), 2);
    assert_eq!(doc["project"]["tabs"][0]["name"], "A");
    assert!(open("switchDiagram", &mut current, Some("missing")).is_err());
    assert_eq!(current, Some(a));
}

#[cfg(unix)]
fn move_file(old: &Path, new: &Path) -> io::Result<()> {
    use rustix::fs::{renameat_with, RenameFlags, CWD};
    renameat_with(CWD, old, CWD, new, RenameFlags::NOREPLACE)?;
    Ok(())
}

#[cfg(windows)]
fn move_file(old: &Path, new: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::MoveFileExW;
    let wide = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<_>>();
    let (from, to) = (wide(old), wide(new));
    // Both buffers are NUL-terminated and live throughout the call. Zero flags forbid replacement.
    if unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), 0) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

pub fn rename(current: &mut Option<PathBuf>, base: &str, input: &str) -> io::Result<Value> {
    let old = current
        .as_ref()
        .ok_or_else(|| io::Error::other("Save the diagram first"))?;
    let input = input.trim();
    let name = if input.to_ascii_lowercase().ends_with(".d2") {
        &input[..input.len() - 3]
    } else {
        input
    };
    let device = name
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end()
        .to_ascii_uppercase();
    if name.is_empty()
        || name.ends_with(['.', ' '])
        || name.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|'])
        || name.chars().any(char::is_control)
        || matches!(device.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || matches!(
            device.as_bytes(),
            [b'C', b'O', b'M', b'1'..=b'9'] | [b'L', b'P', b'T', b'1'..=b'9']
        )
    {
        return Err(io::Error::other(
            "Enter a valid filename without folders or reserved characters.",
        ));
    }
    if super::changed(old, base) {
        return Err(io::Error::other("Disk conflict"));
    }
    let new = old.with_file_name(format!("{name}.d2"));
    if old != &new {
        move_file(old, &new).map_err(|e| {
            if e.kind() == io::ErrorKind::AlreadyExists {
                io::Error::other("That filename is already in use.")
            } else {
                e
            }
        })?;
    }
    *current = Some(new);
    Ok(json!({"path":current,"name":name}))
}

#[test]
fn rename_preserves_source_and_refuses_conflicts() {
    let dir = tempfile::tempdir().unwrap();
    let old = dir.path().join("Start.d2");
    let other = dir.path().join("Other.d2");
    let text = "A -> B\r\n";
    fs::write(&old, text).unwrap();
    fs::write(&other, "C").unwrap();
    let mut current = Some(old.clone());
    for bad in [
        "",
        ".d2",
        "..",
        "../bad",
        "a\\b",
        "CON",
        "Other",
        "bad:stream",
    ] {
        assert!(rename(&mut current, text, bad).is_err());
    }
    assert!(rename(&mut current, "stale", "New").is_err());
    assert_eq!(current, Some(old.clone()));
    assert_eq!(fs::read_to_string(other).unwrap(), "C");
    let result = rename(&mut current, text, "Flow 2.d2").unwrap();
    assert_eq!(result["name"], "Flow 2");
    assert!(!old.exists());
    assert_eq!(fs::read_to_string(current.unwrap()).unwrap(), text);
}

pub fn recycle(path: &Path) -> io::Result<()> {
    #[cfg(target_os = "macos")]
    {
        use trash::macos::{DeleteMethod, TrashContextExtMacos};
        let mut context = trash::TrashContext::new();
        context.set_delete_method(DeleteMethod::NsFileManager);
        context.delete(path).map_err(io::Error::other)
    }
    #[cfg(not(target_os = "macos"))]
    trash::delete(path).map_err(io::Error::other)
}

pub fn delete(
    current: &mut Option<PathBuf>,
    base: &str,
    project: bool,
    recycle_file: impl FnOnce(&Path) -> io::Result<()>,
) -> io::Result<Value> {
    let old = current
        .as_ref()
        .ok_or_else(|| io::Error::other("No saved diagram"))?;
    let mut next = None;
    let mut doc = json!({"path":null,"text":"","base":""});
    if project {
        let mut paths = diagrams(old.parent().unwrap())?;
        let index = paths
            .iter()
            .position(|p| p == old)
            .ok_or_else(|| io::Error::other("Disk conflict"))?;
        paths.remove(index);
        if let Some(path) = paths.get(index).or_else(|| paths.last()) {
            let text = fs::read_to_string(path)?;
            doc = document(path, &text, &paths);
            next = Some(path.clone());
        }
    }
    if !diagram(old)
        || !fs::symlink_metadata(old).is_ok_and(|m| m.is_file())
        || super::changed(old, base)
    {
        return Err(io::Error::other("Disk conflict"));
    }
    recycle_file(old)?;
    *current = next;
    Ok(doc)
}

#[test]
fn delete_moves_to_neighbor_only_after_success() {
    let dir = tempfile::tempdir().unwrap();
    let paths = ["A.d2", "B.d2", "C.d2"].map(|name| dir.path().join(name));
    for path in &paths {
        fs::write(path, "A -> B").unwrap();
    }
    let mut current = Some(paths[1].clone());
    let bin = tempfile::tempdir().unwrap();
    let recycle = |p: &Path| fs::rename(p, bin.path().join(p.file_name().unwrap()));
    assert!(delete(&mut current, "stale", true, recycle).is_err());
    assert!(
        delete(&mut current, "A -> B", true, |_| Err(io::Error::other(
            "failed"
        )))
        .is_err()
    );
    assert_eq!(current.as_ref(), Some(&paths[1]));
    let doc = delete(&mut current, "A -> B", true, recycle).unwrap();
    assert_eq!(doc["project"]["tabs"].as_array().unwrap().len(), 2);
    assert_eq!(current.as_ref(), Some(&paths[2]));
    delete(&mut current, "A -> B", true, recycle).unwrap();
    assert_eq!(current.as_ref(), Some(&paths[0]));
    let blank = delete(&mut current, "A -> B", true, recycle).unwrap();
    assert!(current.is_none());
    assert!(blank["path"].is_null());
    assert_eq!(diagrams(bin.path()).unwrap().len(), 3);
}
