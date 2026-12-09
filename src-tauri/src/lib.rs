use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::Manager;

fn sanitize_date_key(date_key: &str) -> Result<String, String> {
    let trimmed = date_key.trim();
    let bytes = trimmed.as_bytes();
    let valid = bytes.len() == 10
        && bytes[0..4].iter().all(|b| b.is_ascii_digit())
        && bytes[4] == b'-'
        && bytes[5..7].iter().all(|b| b.is_ascii_digit())
        && bytes[7] == b'-'
        && bytes[8..10].iter().all(|b| b.is_ascii_digit());

    if !valid {
        return Err("Invalid date_key format; expected YYYY-MM-DD".to_string());
    }
    Ok(trimmed.to_string())
}

fn ensure_writable_dir(dir: &Path) -> bool {
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(".eld_write_probe");
    if fs::write(&probe, b"").is_ok() {
        let _ = fs::remove_file(&probe);
        return true;
    }
    false
}

fn resolve_logs_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    // Prefer a portable `logs/` directory next to the executable when writable.
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(parent) = exe_path.parent() {
            let portable_logs = parent.join("logs");
            if ensure_writable_dir(&portable_logs) {
                return Ok(portable_logs);
            }
        }
    }

    // Fallback to OS app data directory (e.g. when installed under Program Files).
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
    let fallback_logs = app_data.join("logs");
    fs::create_dir_all(&fallback_logs)
        .map_err(|e| format!("Failed to create logs directory: {e}"))?;
    Ok(fallback_logs)
}

#[tauri::command]
fn write_daily_log(
    app: tauri::AppHandle,
    date_key: String,
    payload: serde_json::Value,
    text_summary: String,
) -> Result<String, String> {
    let safe_date = sanitize_date_key(&date_key)?;
    let logs_dir = resolve_logs_dir(&app)?;

    let json_path = logs_dir.join(format!("{safe_date}.json"));
    let txt_path = logs_dir.join(format!("{safe_date}.txt"));

    let json_str = serde_json::to_string_pretty(&payload)
        .map_err(|e| format!("Failed to serialize daily log JSON: {e}"))?;

    fs::write(&json_path, json_str)
        .map_err(|e| format!("Failed to write {}: {e}", json_path.display()))?;
    fs::write(&txt_path, text_summary)
        .map_err(|e| format!("Failed to write {}: {e}", txt_path.display()))?;

    Ok(logs_dir.to_string_lossy().into_owned())
}

#[tauri::command]
fn open_logs_folder(app: tauri::AppHandle) -> Result<(), String> {
    let logs_dir = resolve_logs_dir(&app)?;

    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(&logs_dir)
            .spawn()
            .map_err(|e| format!("Failed to open File Explorer: {e}"))?;
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&logs_dir)
            .spawn()
            .map_err(|e| format!("Failed to open Finder: {e}"))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(&logs_dir)
            .spawn()
            .map_err(|e| format!("Failed to open file manager: {e}"))?;
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            write_daily_log,
            open_logs_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running Driver ELD Dashboard");
}
