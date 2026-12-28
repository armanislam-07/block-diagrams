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
    let tabs = paths
        .iter()
        .map(|p| json!({"path":p,"name":p.file_stem().and_then(|s| s.to_str())}))
        .collect::<Vec<_>>();
    let result = json!({"path":path,"base":text,"text":text,"project":{"name":folder.file_name().and_then(|s| s.to_str()),"tabs":tabs}});
    *current = Some(path);
    Ok(result)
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
