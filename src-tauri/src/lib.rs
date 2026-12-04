use base64::Engine;
use std::path::PathBuf;
use tauri::Manager;

/// Save bytes (base64 from the webview) atomically, keeping `<file>.bak`.
#[tauri::command]
fn save_file_atomic(path: String, data_base64: String) -> Result<(), String> {
    let data = base64::engine::general_purpose::STANDARD
        .decode(data_base64)
        .map_err(|e| format!("could not decode data: {e}"))?;
    safe_save::atomic_write(&PathBuf::from(path), &data).map_err(|e| e.to_string())
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| format!("{path}: {e}"))
}

// ---------- autosave (crash and power-cut recovery) ----------
// Unsaved work is copied, a few seconds after each change, to one file in the
// app's own data folder (%APPDATA%\com.scarcies.studio on Windows). It is
// written the same safe way as a save, deleted once the work is saved or
// discarded, and offered back on the next launch if it is still there.

fn autosave_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    Ok(dir.join("autosave.scarcies-recovery"))
}

#[tauri::command]
fn autosave_write(app: tauri::AppHandle, text: String) -> Result<(), String> {
    safe_save::atomic_write(&autosave_path(&app)?, text.as_bytes()).map_err(|e| e.to_string())
}

/// The autosaved work, or None when there is nothing to recover. Falls back to the
/// copy kept from the autosave before it if the newest one cannot be read.
#[tauri::command]
fn autosave_read(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = autosave_path(&app)?;
    for p in [path.clone(), safe_save::sibling(&path, ".bak")] {
        match std::fs::read_to_string(&p) {
            Ok(text) if !text.trim().is_empty() => return Ok(Some(text)),
            Ok(_) => continue,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(e) => return Err(format!("{}: {e}", p.display())),
        }
    }
    Ok(None)
}

#[tauri::command]
fn autosave_clear(app: tauri::AppHandle) -> Result<(), String> {
    let path = autosave_path(&app)?;
    for p in [safe_save::sibling(&path, ".bak"), path] {
        match std::fs::remove_file(&p) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("{}: {e}", p.display())),
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            save_file_atomic,
            read_text_file,
            autosave_write,
            autosave_read,
            autosave_clear
        ])
        .run(tauri::generate_context!())
        .expect("error while running Scarcies Studio");
}
