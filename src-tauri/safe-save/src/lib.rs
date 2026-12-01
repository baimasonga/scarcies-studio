//! Atomic saves for project files.
//!
//! A save never touches the existing file until the new contents are fully
//! written and flushed to a temporary file next to it. Then the current file is
//! copied to `<name>.bak` (the last good save) and the temporary file is renamed
//! over the original. If anything fails or the process is interrupted, either
//! the original file or its `.bak` copy is still intact.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

pub fn sibling(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.file_name().map(|n| n.to_os_string()).unwrap_or_default();
    name.push(suffix);
    path.with_file_name(name)
}

/// Write `data` to `path` atomically, keeping the previous version as `path.bak`.
pub fn atomic_write(path: &Path, data: &[u8]) -> io::Result<()> {
    let tmp = sibling(path, ".tmp");
    {
        let mut f = OpenOptions::new().write(true).create(true).truncate(true).open(&tmp)?;
        f.write_all(data)?;
        f.sync_all()?;
    }
    // verify what reached the disk before replacing anything
    let written = fs::read(&tmp)?;
    if written != data {
        let _ = fs::remove_file(&tmp);
        return Err(io::Error::new(io::ErrorKind::Other, "verification of the written file failed"));
    }
    if path.exists() {
        fs::copy(path, sibling(path, ".bak"))?;
    }
    // std::fs::rename replaces an existing destination on Windows and Unix
    fs::rename(&tmp, path)?;
    if let Some(dir) = path.parent() {
        // best effort: persist the rename on Unix; directories cannot be opened on Windows
        if let Ok(d) = File::open(dir) {
            let _ = d.sync_all();
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmpdir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("safe-save-test-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn writes_new_file_without_backup() {
        let d = tmpdir("new");
        let p = d.join("a.scarcies");
        atomic_write(&p, b"v1").unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"v1");
        assert!(!sibling(&p, ".bak").exists());
        assert!(!sibling(&p, ".tmp").exists());
    }

    #[test]
    fn keeps_previous_version_as_backup() {
        let d = tmpdir("bak");
        let p = d.join("a.scarcies");
        atomic_write(&p, b"v1").unwrap();
        atomic_write(&p, b"v2").unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"v2");
        assert_eq!(fs::read(sibling(&p, ".bak")).unwrap(), b"v1");
    }

    #[test]
    fn interrupted_save_leaves_original_intact() {
        // simulate a crash after the temp file was written but before rename:
        let d = tmpdir("crash");
        let p = d.join("a.scarcies");
        atomic_write(&p, b"good").unwrap();
        fs::write(sibling(&p, ".tmp"), b"half-writ").unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"good");
        // the next save cleans up and succeeds
        atomic_write(&p, b"next").unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"next");
        assert_eq!(fs::read(sibling(&p, ".bak")).unwrap(), b"good");
    }

    #[test]
    fn failed_save_does_not_touch_existing_file() {
        let d = tmpdir("fail");
        let p = d.join("a.scarcies");
        atomic_write(&p, b"good").unwrap();
        // make the temp path a directory so creating the temp file fails
        fs::create_dir_all(sibling(&p, ".tmp")).unwrap();
        assert!(atomic_write(&p, b"bad").is_err());
        assert_eq!(fs::read(&p).unwrap(), b"good");
    }
}
