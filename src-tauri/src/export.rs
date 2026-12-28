use super::atomic;
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use std::{io, path::Path};

fn clipboard_image(bytes: &[u8]) -> io::Result<arboard::ImageData<'static>> {
    let rgba = image::load_from_memory_with_format(bytes, image::ImageFormat::Png)
        .map_err(io::Error::other)?
        .into_rgba8();
    Ok(arboard::ImageData {
        width: rgba.width() as usize,
        height: rgba.height() as usize,
        bytes: rgba.into_raw().into(),
    })
}
fn write(path: &Path, source: Option<&Path>, ext: &str, bytes: &[u8]) -> io::Result<()> {
    if !path
        .extension()
        .is_some_and(|s| s.eq_ignore_ascii_case(ext))
        || source.is_some_and(|s| {
            s == path || path.exists() && s.canonicalize().ok() == path.canonicalize().ok()
        })
    {
        return Err(io::Error::other(format!(
            "Choose a separate .{ext} file for export"
        )));
    }
    atomic(path, bytes)
}
pub fn output(source: Option<&Path>, data: &Value) -> io::Result<Value> {
    let kind = data["kind"].as_str().unwrap_or_default();
    let payload = data["payload"]
        .as_str()
        .ok_or_else(|| io::Error::other("Empty export"))?;
    let (ext, bytes) = match kind {
        "svg" => ("svg", payload.as_bytes().to_vec()),
        "png" | "copy" => ("png", STANDARD.decode(payload).map_err(io::Error::other)?),
        _ => return Err(io::Error::other("Invalid export format")),
    };
    if kind == "copy" {
        let image = clipboard_image(&bytes)?;
        arboard::Clipboard::new()
            .and_then(|mut clipboard| clipboard.set_image(image))
            .map_err(io::Error::other)?;
        return Ok(json!("PNG copied to clipboard"));
    }
    let stem = source
        .and_then(Path::file_stem)
        .and_then(|s| s.to_str())
        .unwrap_or("diagram");
    let mut dialog = rfd::FileDialog::new()
        .add_filter(ext.to_uppercase(), &[ext])
        .set_file_name(format!("{stem}.{ext}"));
    if let Some(dir) = source.and_then(Path::parent) {
        dialog = dialog.set_directory(dir)
    }
    let Some(path) = dialog.save_file() else {
        return Ok(Value::Null);
    };
    write(&path, source, ext, &bytes)?;
    Ok(json!(format!("Exported {}", path.display())))
}
#[test]
fn protect_source_and_preserve_output() {
    let tmp = tempfile::tempdir().unwrap();
    let src = tmp.path().join("original.d2");
    atomic(&src, "x -> y").unwrap();
    assert!(write(&src, Some(&src), "svg", b"bad").is_err());
    assert_eq!(std::fs::read_to_string(&src).unwrap(), "x -> y");
    let out = tmp.path().join("diagram.svg");
    write(&out, Some(&src), "svg", b"<svg/>").unwrap();
    assert_eq!(std::fs::read(out).unwrap(), b"<svg/>");
}
#[test]
fn clipboard_decodes_png_as_rgba() {
    let bytes = include_bytes!("../icons/32x32.png");
    let img = clipboard_image(bytes).unwrap();
    assert_eq!((img.width, img.height, img.bytes.len()), (32, 32, 4096));
    assert!(clipboard_image(b"bad").is_err());
}
