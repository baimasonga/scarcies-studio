use base64::Engine;
use std::path::PathBuf;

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![save_file_atomic, read_text_file])
        .run(tauri::generate_context!())
        .expect("error while running Scarcies Studio");
}
