use crate::state::AppState;
use base64::Engine;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

/// Lightweight cloneable handle to the icon cache (safe to move into `spawn_blocking`).
#[derive(Clone)]
pub struct IconCacheCtx {
    pub cache_dir: PathBuf,
    pub mem_cache: Arc<Mutex<HashMap<String, String>>>,
}

impl IconCacheCtx {
    pub fn from_state(state: &AppState) -> Self {
        Self {
            cache_dir: state.data_dir.join("icon-cache"),
            mem_cache: Arc::clone(&state.icon_cache),
        }
    }
}

fn cache_key_hash(key: &str, size: u32) -> String {
    let mut hasher = Sha256::new();
    hasher.update(key.to_lowercase().as_bytes());
    hasher.update(b"@");
    hasher.update(size.to_string().as_bytes());
    let digest = hasher.finalize();
    let mut out = String::with_capacity(24);
    for b in &digest[..12] {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

fn png_bytes_to_data_url(bytes: &[u8]) -> String {
    let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
    format!("data:image/png;base64,{b64}")
}

fn lookup_mem_or_disk(ctx: &IconCacheCtx, cache_key: &str, size: u32) -> (Option<String>, PathBuf) {
    let hash = cache_key_hash(cache_key, size);
    let png_path = ctx.cache_dir.join(format!("{hash}.png"));

    if let Ok(map) = ctx.mem_cache.lock() {
        if let Some(cached) = map.get(&hash) {
            return (Some(cached.clone()), png_path);
        }
    }

    if let Ok(meta) = fs::metadata(&png_path) {
        if meta.is_file() && meta.len() > 64 && meta.len() <= 1024 * 1024 {
            if let Ok(bytes) = fs::read(&png_path) {
                if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
                    let url = png_bytes_to_data_url(&bytes);
                    if let Ok(mut map) = ctx.mem_cache.lock() {
                        map.insert(hash, url.clone());
                    }
                    return (Some(url), png_path);
                }
            }
        }
    }

    (None, png_path)
}

fn store_png_cache(ctx: &IconCacheCtx, cache_key: &str, size: u32, png_bytes: &[u8]) -> Option<String> {
    if png_bytes.len() < 64 || !png_bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
        return None;
    }
    let hash = cache_key_hash(cache_key, size);
    let _ = fs::create_dir_all(&ctx.cache_dir);
    let png_path = ctx.cache_dir.join(format!("{hash}.png"));
    let _ = fs::write(&png_path, png_bytes);

    let url = png_bytes_to_data_url(png_bytes);
    if let Ok(mut map) = ctx.mem_cache.lock() {
        map.insert(hash, url.clone());
    }
    Some(url)
}

/// Public API: extract (or load from cache) a crisp PNG icon for an executable, `.lnk`, UWP `shell:AppsFolder\...`, folder, or file.
pub fn get_cached_icon_data_url(state: &AppState, target: &str, size: u32) -> Option<String> {
    let ctx = IconCacheCtx::from_state(state);
    get_cached_icon_data_url_ctx(&ctx, target, size)
}

pub fn get_cached_icon_data_url_ctx(ctx: &IconCacheCtx, target: &str, size: u32) -> Option<String> {
    let clean = target.trim();
    if clean.is_empty() {
        return None;
    }
    let norm_size = size.max(48).min(128);
    let (cached, _) = lookup_mem_or_disk(ctx, clean, norm_size);
    if cached.is_some() {
        return cached;
    }

    let png_bytes = extract_native_icon_png(clean, norm_size)?;
    store_png_cache(ctx, clean, norm_size, &png_bytes)
}

/// Extracts icon optimized for directory listings and Desktop items:
/// - `.exe`, `.lnk`, `.ico`, `.url`, `shell:AppsFolder\` are cached per full path.
/// - Folders without custom exe are cached under `dir:folder` (unless Windows custom icon exists via path).
/// - Regular documents/media share cache by lowercase extension (e.g. `ext:.pdf`) for instant folder rendering.
pub fn extract_icon_for_file_or_ext_ctx(
    ctx: &IconCacheCtx,
    path: &str,
    is_dir: bool,
    size: u32,
) -> Option<String> {
    let clean = path.trim();
    if clean.is_empty() {
        return None;
    }
    let norm_size = size.max(48).min(128);
    let lower = clean.to_lowercase();

    let use_full_path = lower.starts_with("shell:appsfolder\\")
        || lower.ends_with(".exe")
        || lower.ends_with(".lnk")
        || lower.ends_with(".ico")
        || lower.ends_with(".url");

    if use_full_path {
        return get_cached_icon_data_url_ctx(ctx, clean, norm_size);
    }

    if is_dir {
        let key = "dir:folder";
        let (cached, _) = lookup_mem_or_disk(ctx, key, norm_size);
        if cached.is_some() {
            return cached;
        }
        let png_bytes = extract_native_icon_png(clean, norm_size)
            .or_else(|| extract_shell_ext_icon_png("", true, norm_size))?;
        return store_png_cache(ctx, key, norm_size, &png_bytes);
    }

    let ext = Path::new(clean)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();

    if ext.is_empty() {
        let key = "ext:__none__";
        let (cached, _) = lookup_mem_or_disk(ctx, key, norm_size);
        if cached.is_some() {
            return cached;
        }
        let png_bytes = extract_shell_ext_icon_png("file", false, norm_size)?;
        return store_png_cache(ctx, key, norm_size, &png_bytes);
    }

    let key = format!("ext:.{ext}");
    let (cached, _) = lookup_mem_or_disk(ctx, &key, norm_size);
    if cached.is_some() {
        return cached;
    }
    let png_bytes = extract_shell_ext_icon_png(&format!("file.{ext}"), false, norm_size)
        .or_else(|| extract_native_icon_png(clean, norm_size))?;
    store_png_cache(ctx, &key, norm_size, &png_bytes)
}

pub fn extract_icon_for_file_or_ext(
    state: &AppState,
    path: &str,
    is_dir: bool,
    size: u32,
) -> Option<String> {
    let ctx = IconCacheCtx::from_state(state);
    extract_icon_for_file_or_ext_ctx(&ctx, path, is_dir, size)
}

/// Extracts icon for a running top-level window (uses executable path first, then WM_GETICON / GCLP_HICON fallback).
pub fn extract_icon_for_window_ctx(
    ctx: &IconCacheCtx,
    exe_path: Option<&str>,
    process_name: &str,
    hwnd_raw: u64,
) -> Option<String> {
    if let Some(exe) = exe_path {
        if !exe.trim().is_empty() {
            if let Some(url) = get_cached_icon_data_url_ctx(ctx, exe, 64) {
                return Some(url);
            }
        }
    }

    let cache_key = format!("hwnd_proc:{}", process_name.to_lowercase());
    let (cached, _) = lookup_mem_or_disk(ctx, &cache_key, 64);
    if cached.is_some() {
        return cached;
    }

    let png_bytes = extract_hwnd_icon_png(hwnd_raw)?;
    store_png_cache(ctx, &cache_key, 64, &png_bytes)
}

#[cfg(windows)]
mod win_icons {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::path::{Path, PathBuf};
    use std::process::Command;
    use std::os::windows::process::CommandExt;
    use windows::core::{Interface, PCWSTR, PWSTR};
    use windows::Win32::Foundation::{HWND, LPARAM, S_FALSE, S_OK, SIZE, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP, HGDIOBJ,
    };
    use windows::Win32::Storage::FileSystem::{FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_NORMAL};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, IPersistFile, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED, STGM_READ,
    };
    use windows::Win32::UI::Controls::{IImageList, ILD_TRANSPARENT};
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, IShellLinkW, SHCreateItemFromParsingName, SHGetFileInfoW,
        SHGetImageList, ShellLink, SHFILEINFOW, SHGFI_SYSICONINDEX, SHGFI_USEFILEATTRIBUTES,
        SHIL_EXTRALARGE, SHIL_JUMBO, SIIGBF_BIGGERSIZEOK, SIIGBF_ICONONLY,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        DestroyIcon, GetClassLongPtrW, GetIconInfo, PrivateExtractIconsW, SendMessageTimeoutW,
        GCLP_HICON, GCLP_HICONSM, HICON, ICONINFO, ICON_BIG, ICON_SMALL2, SMTO_ABORTIFHUNG,
        WM_GETICON,
    };

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    fn to_wide_null(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(Some(0)).collect()
    }

    fn to_wide_260(s: &str) -> [u16; 260] {
        let mut buf = [0u16; 260];
        for (i, ch) in OsStr::new(s).encode_wide().take(259).enumerate() {
            buf[i] = ch;
        }
        buf
    }

    fn expand_env_vars(input: &str) -> String {
        let mut out = input.to_string();
        for key in ["SystemRoot", "WINDIR", "ProgramFiles", "ProgramFiles(x86)", "APPDATA", "LOCALAPPDATA", "USERPROFILE", "ProgramData"] {
            let token = format!("%{key}%");
            if let Ok(val) = std::env::var(key) {
                // Case-insensitive replace
                let lower = out.to_lowercase();
                let tlower = token.to_lowercase();
                if let Some(pos) = lower.find(&tlower) {
                    out.replace_range(pos..pos + token.len(), &val);
                }
            }
        }
        out
    }

    struct ComGuard {
        should_uninit: bool,
    }

    impl ComGuard {
        fn init_sta() -> Self {
            let hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
            let should_uninit = hr == S_OK || hr == S_FALSE;
            Self { should_uninit }
        }
    }

    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.should_uninit {
                unsafe { CoUninitialize() };
            }
        }
    }

    fn encode_rgba_png(rgba: &[u8], width: u32, height: u32) -> Option<Vec<u8>> {
        if width == 0 || height == 0 || rgba.len() != (width as usize * height as usize * 4) {
            return None;
        }
        let mut out = Vec::with_capacity(4096);
        {
            let mut encoder = png::Encoder::new(&mut out, width, height);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().ok()?;
            writer.write_image_data(rgba).ok()?;
        }
        Some(out)
    }

    fn hbitmap_to_bgra(hbm: HBITMAP) -> Option<(Vec<u8>, i32, i32)> {
        unsafe {
            let mut bm = BITMAP::default();
            let got = GetObjectW(
                HGDIOBJ(hbm.0),
                std::mem::size_of::<BITMAP>() as i32,
                Some(&mut bm as *mut _ as *mut _),
            );
            if got == 0 || bm.bmWidth <= 0 || bm.bmHeight <= 0 {
                return None;
            }
            let width = bm.bmWidth;
            let height = bm.bmHeight;

            let mut bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: width,
                    biHeight: -height, // top-down DIB
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };

            let mut buf = vec![0u8; (width as usize) * (height as usize) * 4];
            let hdc = GetDC(None);
            let lines = GetDIBits(
                hdc,
                hbm,
                0,
                height as u32,
                Some(buf.as_mut_ptr() as *mut _),
                &mut bmi,
                DIB_RGB_COLORS,
            );
            ReleaseDC(None, hdc);

            if lines == 0 {
                return None;
            }
            Some((buf, width, height))
        }
    }

    fn hbitmap_to_png_bytes(hbm: HBITMAP, destroy: bool) -> Option<Vec<u8>> {
        let res = hbitmap_to_bgra(hbm).and_then(|(mut buf, w, h)| {
            let mut any_alpha = false;
            let mut any_rgb = false;
            for px in buf.chunks_exact_mut(4) {
                px.swap(0, 2); // BGRA -> RGBA
                if px[3] != 0 {
                    any_alpha = true;
                }
                if px[0] != 0 || px[1] != 0 || px[2] != 0 {
                    any_rgb = true;
                }
            }
            if !any_rgb && !any_alpha {
                return None;
            }
            if !any_alpha {
                // Opaque legacy bitmap without alpha channel
                for px in buf.chunks_exact_mut(4) {
                    px[3] = 255;
                }
            }
            encode_rgba_png(&buf, w as u32, h as u32)
        });
        if destroy && !hbm.is_invalid() {
            unsafe {
                let _ = DeleteObject(HGDIOBJ(hbm.0));
            }
        }
        res
    }

    fn hicon_to_png_bytes(hicon: HICON, destroy_icon: bool) -> Option<Vec<u8>> {
        if hicon.is_invalid() {
            return None;
        }
        let png = unsafe {
            let mut info = ICONINFO::default();
            if GetIconInfo(hicon, &mut info).is_err() {
                if destroy_icon {
                    let _ = DestroyIcon(hicon);
                }
                return None;
            }

            let out = if !info.hbmColor.is_invalid() {
                hbitmap_to_bgra(info.hbmColor).and_then(|(mut buf, w, h)| {
                    let mut any_alpha = false;
                    let mut any_rgb = false;
                    for px in buf.chunks_exact_mut(4) {
                        px.swap(0, 2); // BGRA -> RGBA
                        if px[3] != 0 {
                            any_alpha = true;
                        }
                        if px[0] != 0 || px[1] != 0 || px[2] != 0 {
                            any_rgb = true;
                        }
                    }

                    if !any_alpha && !info.hbmMask.is_invalid() {
                        if let Some((mask, mw, mh)) = hbitmap_to_bgra(info.hbmMask) {
                            if mw == w && mh == h {
                                for (px, mpx) in buf.chunks_exact_mut(4).zip(mask.chunks_exact(4)) {
                                    // In AND mask, white (non-zero) = transparent, black (0) = opaque
                                    let is_transparent = mpx[0] > 127 && mpx[1] > 127 && mpx[2] > 127;
                                    px[3] = if is_transparent { 0 } else { 255 };
                                    if px[3] > 0 {
                                        any_alpha = true;
                                    }
                                }
                            }
                        }
                    }

                    if !any_rgb && !any_alpha {
                        return None;
                    }
                    if !any_alpha {
                        for px in buf.chunks_exact_mut(4) {
                            px[3] = 255;
                        }
                    }
                    encode_rgba_png(&buf, w as u32, h as u32)
                })
            } else {
                None
            };

            if !info.hbmColor.is_invalid() {
                let _ = DeleteObject(HGDIOBJ(info.hbmColor.0));
            }
            if !info.hbmMask.is_invalid() {
                let _ = DeleteObject(HGDIOBJ(info.hbmMask.0));
            }
            out
        };

        if destroy_icon {
            unsafe {
                let _ = DestroyIcon(hicon);
            }
        }
        png
    }

    fn try_shell_item_image_factory(target: &str, size: u32, allow_non_icon: bool) -> Option<Vec<u8>> {
        let wide = to_wide_null(target);
        unsafe {
            let factory: IShellItemImageFactory =
                SHCreateItemFromParsingName(PCWSTR(wide.as_ptr()), None).ok()?;
            let sz = SIZE {
                cx: size as i32,
                cy: size as i32,
            };
            let flags = if allow_non_icon {
                SIIGBF_BIGGERSIZEOK
            } else {
                SIIGBF_ICONONLY | SIIGBF_BIGGERSIZEOK
            };
            let hbm = factory.GetImage(sz, flags).ok()?;
            hbitmap_to_png_bytes(hbm, true)
        }
    }

    fn try_private_extract(path: &str, index: i32, size: u32) -> Option<Vec<u8>> {
        let expanded = expand_env_vars(path.trim_matches('"').trim());
        if expanded.is_empty() || !Path::new(&expanded).exists() {
            return None;
        }
        let wide = to_wide_260(&expanded);
        let mut icons = [HICON::default(); 1];
        let mut icon_id = 0u32;
        let extracted = unsafe {
            PrivateExtractIconsW(
                &wide,
                index,
                size as i32,
                size as i32,
                Some(&mut icons),
                Some(&mut icon_id),
                0,
            )
        };
        if extracted > 0 && !icons[0].is_invalid() {
            return hicon_to_png_bytes(icons[0], true);
        }
        None
    }

    fn try_lnk_explicit(lnk_path: &str, size: u32) -> Option<Vec<u8>> {
        if !Path::new(lnk_path).exists() {
            return None;
        }
        unsafe {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
            let persist: IPersistFile = link.cast().ok()?;
            let wide = to_wide_null(lnk_path);
            persist.Load(PCWSTR(wide.as_ptr()), STGM_READ).ok()?;

            let mut icon_buf = [0u16; 260];
            let mut icon_idx = 0i32;
            if link.GetIconLocation(&mut icon_buf, &mut icon_idx).is_ok() {
                let len = icon_buf.iter().position(|&c| c == 0).unwrap_or(icon_buf.len());
                if len > 0 {
                    let loc = String::from_utf16_lossy(&icon_buf[..len]);
                    if let Some(png) = try_private_extract(&loc, icon_idx, size) {
                        return Some(png);
                    }
                }
            }

            let mut target_buf = [0u16; 260];
            let mut find_data = windows::Win32::Storage::FileSystem::WIN32_FIND_DATAW::default();
            if link.GetPath(&mut target_buf, &mut find_data, 0).is_ok() {
                let len = target_buf.iter().position(|&c| c == 0).unwrap_or(target_buf.len());
                if len > 0 {
                    let resolved = String::from_utf16_lossy(&target_buf[..len]);
                    if let Some(png) = try_shell_item_image_factory(&resolved, size, false) {
                        return Some(png);
                    }
                    if let Some(png) = try_private_extract(&resolved, 0, size) {
                        return Some(png);
                    }
                }
            }
        }
        None
    }

    fn try_sh_image_list(path_or_ext: &str, is_dir: bool, use_file_attributes: bool) -> Option<Vec<u8>> {
        let wide = to_wide_null(path_or_ext);
        let mut shfi = SHFILEINFOW::default();
        let mut flags = SHGFI_SYSICONINDEX;
        let mut attrs = 0u32;
        if use_file_attributes {
            flags |= SHGFI_USEFILEATTRIBUTES;
            attrs = if is_dir {
                FILE_ATTRIBUTE_DIRECTORY.0
            } else {
                FILE_ATTRIBUTE_NORMAL.0
            };
        }
        unsafe {
            let res = SHGetFileInfoW(
                PCWSTR(wide.as_ptr()),
                windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES(attrs),
                Some(&mut shfi),
                std::mem::size_of::<SHFILEINFOW>() as u32,
                flags,
            );
            if res == 0 {
                return None;
            }
            for list_id in [SHIL_EXTRALARGE, SHIL_JUMBO] {
                if let Ok(img_list) = SHGetImageList::<IImageList>(list_id as i32) {
                    if let Ok(hicon) = img_list.GetIcon(shfi.iIcon, ILD_TRANSPARENT.0) {
                        if let Some(png) = hicon_to_png_bytes(hicon, true) {
                            return Some(png);
                        }
                    }
                }
            }
        }
        None
    }

    fn try_uwp_manifest_logo(aumid: &str) -> Option<Vec<u8>> {
        let pkg_family = aumid.split('!').next()?.trim();
        if pkg_family.is_empty() {
            return None;
        }
        let escaped = pkg_family.replace('\'', "''");
        let script = format!(
            "$p = Get-AppxPackage | Where-Object {{ $_.PackageFamilyName -eq '{escaped}' }} | Select-Object -First 1; if ($p) {{ $p.InstallLocation }}"
        );
        let out = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .ok()?;
        let install_loc = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if install_loc.is_empty() {
            return None;
        }

        let install_path = PathBuf::from(&install_loc);
        let manifest_path = install_path.join("AppxManifest.xml");
        let manifest = std::fs::read_to_string(manifest_path).ok()?;

        // Search for Square44x44Logo, Square150x150Logo or Logo PNG attribute values
        let mut rel_candidates = Vec::new();
        for attr in ["Square44x44Logo=\"", "Square150x150Logo=\"", "Logo=\""] {
            if let Some(start) = manifest.find(attr) {
                let rest = &manifest[start + attr.len()..];
                if let Some(end) = rest.find('"') {
                    rel_candidates.push(rest[..end].replace('/', "\\"));
                }
            }
        }

        for rel in rel_candidates {
            let direct = install_path.join(&rel);
            if direct.is_file() {
                if let Ok(bytes) = std::fs::read(&direct) {
                    if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
                        return Some(bytes);
                    }
                }
            }
            // Match scaled variants like Square44x44Logo.scale-200.png or targetsize-64.png
            if let (Some(parent), Some(stem)) = (direct.parent(), direct.file_stem().and_then(|s| s.to_str())) {
                let stem_lower = stem.to_lowercase();
                if let Ok(entries) = std::fs::read_dir(parent) {
                    let mut best: Option<(u64, PathBuf)> = None;
                    for e in entries.flatten() {
                        let p = e.path();
                        let fname = p.file_name().and_then(|n| n.to_str()).unwrap_or("").to_lowercase();
                        if fname.starts_with(&stem_lower) && fname.ends_with(".png") {
                            let len = e.metadata().map(|m| m.len()).unwrap_or(0);
                            if len > 256 && len < 512 * 1024 {
                                if best.as_ref().map(|(bl, _)| len > *bl).unwrap_or(true) {
                                    best = Some((len, p));
                                }
                            }
                        }
                    }
                    if let Some((_, best_path)) = best {
                        if let Ok(bytes) = std::fs::read(best_path) {
                            if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
                                return Some(bytes);
                            }
                        }
                    }
                }
            }
        }
        None
    }

    pub fn extract_native_icon_png(target: &str, size: u32) -> Option<Vec<u8>> {
        let _com = ComGuard::init_sta();
        let lower = target.to_lowercase();

        // 1. Primary path: IShellItemImageFactory (works natively for .exe, .lnk, UWP shell:AppsFolder\, folders, files)
        if let Some(png) = try_shell_item_image_factory(target, size, false) {
            return Some(png);
        }

        if lower.starts_with("shell:appsfolder\\") {
            if let Some(png) = try_shell_item_image_factory(target, size, true) {
                return Some(png);
            }
            let aumid = &target["shell:AppsFolder\\".len()..];
            if let Some(png) = try_uwp_manifest_logo(aumid) {
                return Some(png);
            }
            return None;
        }

        // 2. Explicit .lnk resolution respecting IconLocation + target
        if lower.ends_with(".lnk") {
            if let Some(png) = try_lnk_explicit(target, size) {
                return Some(png);
            }
        }

        // 3. Direct executable / icon resource extraction at high res
        if lower.ends_with(".exe") || lower.ends_with(".ico") || lower.ends_with(".dll") {
            if let Some(png) = try_private_extract(target, 0, size) {
                return Some(png);
            }
        }

        // 4. Shell image list (48x48 ExtraLarge / 256x256 Jumbo)
        if let Some(png) = try_sh_image_list(target, Path::new(target).is_dir(), false) {
            return Some(png);
        }

        None
    }

    pub fn extract_shell_ext_icon_png(fake_filename: &str, is_dir: bool, _size: u32) -> Option<Vec<u8>> {
        let _com = ComGuard::init_sta();
        try_sh_image_list(fake_filename, is_dir, true)
    }

    pub fn extract_hwnd_icon_png(hwnd_raw: u64) -> Option<Vec<u8>> {
        let hwnd = HWND(hwnd_raw as *mut _);
        unsafe {
            for kind in [ICON_BIG, ICON_SMALL2] {
                let mut res = 0usize;
                let ok = SendMessageTimeoutW(
                    hwnd,
                    WM_GETICON,
                    WPARAM(kind as usize),
                    LPARAM(0),
                    SMTO_ABORTIFHUNG,
                    150,
                    Some(&mut res),
                );
                if ok.0 != 0 && res != 0 {
                    if let Some(png) = hicon_to_png_bytes(HICON(res as *mut _), false) {
                        return Some(png);
                    }
                }
            }
            for idx in [GCLP_HICON, GCLP_HICONSM] {
                let h = GetClassLongPtrW(hwnd, idx);
                if h != 0 {
                    if let Some(png) = hicon_to_png_bytes(HICON(h as *mut _), false) {
                        return Some(png);
                    }
                }
            }
        }
        None
    }

    #[allow(dead_code)]
    fn _unused_pwstr_check(_p: PWSTR) {}
}

#[cfg(windows)]
fn extract_native_icon_png(target: &str, size: u32) -> Option<Vec<u8>> {
    win_icons::extract_native_icon_png(target, size)
}

#[cfg(not(windows))]
fn extract_native_icon_png(_target: &str, _size: u32) -> Option<Vec<u8>> {
    None
}

#[cfg(windows)]
fn extract_shell_ext_icon_png(fake_filename: &str, is_dir: bool, size: u32) -> Option<Vec<u8>> {
    win_icons::extract_shell_ext_icon_png(fake_filename, is_dir, size)
}

#[cfg(not(windows))]
fn extract_shell_ext_icon_png(_fake_filename: &str, _is_dir: bool, _size: u32) -> Option<Vec<u8>> {
    None
}

#[cfg(windows)]
fn extract_hwnd_icon_png(hwnd_raw: u64) -> Option<Vec<u8>> {
    win_icons::extract_hwnd_icon_png(hwnd_raw)
}

#[cfg(not(windows))]
fn extract_hwnd_icon_png(_hwnd_raw: u64) -> Option<Vec<u8>> {
    None
}
