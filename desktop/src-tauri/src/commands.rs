use crate::{
    http::Workspace,
    model::{OrbitState, Preferences, Snapshot, Source},
    service::Service,
};
use std::sync::Arc;
pub struct LiveState(pub Result<Arc<Service>, String>);
fn service(state: &tauri::State<'_, LiveState>) -> Result<Arc<Service>, String> {
    state.0.clone()
}
async fn blocking<T: Send + 'static>(
    action: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(action)
        .await
        .map_err(|_| "Orbit could not finish this operation. Relaunch and try again.".to_string())?
}
#[tauri::command]
pub async fn get_snapshot(state: tauri::State<'_, LiveState>) -> Result<Snapshot, String> {
    let s = service(&state)?;
    blocking(move || Ok(s.snapshot())).await
}
#[tauri::command]
pub async fn set_orbit_state(
    id: String,
    orbit_state: OrbitState,
    state: tauri::State<'_, LiveState>,
) -> Result<Snapshot, String> {
    let s = service(&state)?;
    blocking(move || s.set_state(&id, orbit_state)).await
}
#[tauri::command]
pub async fn set_hidden(
    ids: Vec<String>,
    hidden: bool,
    state: tauri::State<'_, LiveState>,
) -> Result<Snapshot, String> {
    let s = service(&state)?;
    blocking(move || s.set_hidden(&ids, hidden)).await
}
#[tauri::command]
pub async fn save_preferences(
    preferences: Preferences,
    state: tauri::State<'_, LiveState>,
) -> Result<Snapshot, String> {
    let s = service(&state)?;
    blocking(move || s.save_preferences(preferences)).await
}
#[tauri::command]
pub async fn save_note(
    id: String,
    title: String,
    body: String,
    state: tauri::State<'_, LiveState>,
) -> Result<Snapshot, String> {
    let s = service(&state)?;
    blocking(move || s.save_note(&id, &title, &body)).await
}
#[tauri::command]
pub async fn set_note_pinned(
    id: String,
    pinned: bool,
    state: tauri::State<'_, LiveState>,
) -> Result<Snapshot, String> {
    let s = service(&state)?;
    blocking(move || s.set_note_pinned(&id, pinned)).await
}
#[tauri::command]
pub async fn set_note_links(
    id: String,
    links: Vec<String>,
    state: tauri::State<'_, LiveState>,
) -> Result<Snapshot, String> {
    let s = service(&state)?;
    blocking(move || s.set_note_links(&id, &links)).await
}
#[tauri::command]
pub async fn delete_note(
    id: String,
    state: tauri::State<'_, LiveState>,
) -> Result<Snapshot, String> {
    let s = service(&state)?;
    blocking(move || s.delete_note(&id)).await
}
// `base_url` is the Redmine server; ClickUp ignores it and uses `workspace_id` instead.
#[tauri::command]
pub async fn connect_source(
    source: Source,
    base_url: Option<String>,
    api_key: String,
    workspace_id: Option<String>,
    state: tauri::State<'_, LiveState>,
) -> Result<Snapshot, String> {
    let s = service(&state)?;
    blocking(move || {
        s.connect(
            source,
            base_url.as_deref().unwrap_or(""),
            &api_key,
            workspace_id.as_deref(),
        )
    })
    .await
}
#[tauri::command]
pub async fn list_workspaces(
    source: Source,
    api_key: String,
    state: tauri::State<'_, LiveState>,
) -> Result<Vec<Workspace>, String> {
    let s = service(&state)?;
    blocking(move || s.workspaces(source, &api_key)).await
}
#[tauri::command]
pub async fn refresh_source(
    source: Source,
    state: tauri::State<'_, LiveState>,
) -> Result<(), String> {
    service(&state)?.refresh(source)
}
#[tauri::command]
pub async fn disconnect_source(
    source: Source,
    state: tauri::State<'_, LiveState>,
) -> Result<Snapshot, String> {
    let s = service(&state)?;
    blocking(move || s.disconnect(source)).await
}
#[tauri::command]
pub async fn open_source_task(
    id: String,
    state: tauri::State<'_, LiveState>,
) -> Result<(), String> {
    let s = service(&state)?;
    blocking(move || {
        let url = s.source_url(&id)?;
        // Invoke the native URL opener with one argument, never a shell command.
        let status = std::process::Command::new("/usr/bin/open")
            .arg(url)
            .status()
            .map_err(|_| "Could not open the source task.".to_string())?;
        if !status.success() {
            return Err("Could not open the source task.".into());
        }
        Ok(())
    })
    .await
}
#[tauri::command]
pub async fn list_vpns() -> Result<Vec<String>, String> {
    blocking(|| Ok(crate::vpn::list())).await
}

// Real Claude Code sessions (agents.rs). The commands fail with the reason when tracking could
// not start, for example when Orbit's folder is not writable.
pub struct AgentsState(pub Result<Arc<crate::agents::Agents>, String>);
fn agents(state: &tauri::State<'_, AgentsState>) -> Result<Arc<crate::agents::Agents>, String> {
    state.0.clone()
}
#[tauri::command]
pub async fn agents_status(
    state: tauri::State<'_, AgentsState>,
) -> Result<crate::agents::AgentsStatus, String> {
    let a = agents(&state)?;
    blocking(move || Ok(a.status())).await
}
#[tauri::command]
pub async fn agents_preview(
    connect: bool,
    state: tauri::State<'_, AgentsState>,
) -> Result<crate::agents::SettingsPreview, String> {
    let a = agents(&state)?;
    blocking(move || a.preview(connect)).await
}
#[tauri::command]
pub async fn agents_connect(
    state: tauri::State<'_, AgentsState>,
) -> Result<crate::agents::AgentsStatus, String> {
    let a = agents(&state)?;
    blocking(move || a.connect()).await
}
#[tauri::command]
pub async fn agents_disconnect(
    state: tauri::State<'_, AgentsState>,
) -> Result<crate::agents::AgentsStatus, String> {
    let a = agents(&state)?;
    blocking(move || a.disconnect()).await
}
#[tauri::command]
pub async fn agents_ack(
    id: String,
    state: tauri::State<'_, AgentsState>,
) -> Result<Vec<crate::agents::SessionView>, String> {
    let a = agents(&state)?;
    blocking(move || Ok(a.ack(&id))).await
}
#[tauri::command]
pub async fn agents_assign(
    id: String,
    task_id: Option<String>,
    state: tauri::State<'_, AgentsState>,
) -> Result<Vec<crate::agents::SessionView>, String> {
    let a = agents(&state)?;
    blocking(move || a.assign(&id, task_id)).await
}
#[tauri::command]
pub async fn agents_transcript(
    id: String,
    state: tauri::State<'_, AgentsState>,
) -> Result<Vec<crate::agents::Line>, String> {
    let a = agents(&state)?;
    blocking(move || Ok(a.transcript(&id))).await
}

// Starting sessions from the launch console (agents.rs and launch.rs).
#[tauri::command]
pub async fn agents_launch_options(
    state: tauri::State<'_, AgentsState>,
) -> Result<crate::agents::LaunchOptions, String> {
    let a = agents(&state)?;
    blocking(move || Ok(a.launch_options())).await
}
#[tauri::command]
pub async fn agents_check_repo(
    path: String,
    state: tauri::State<'_, AgentsState>,
) -> Result<crate::agents::RepoInfo, String> {
    let a = agents(&state)?;
    blocking(move || a.check_repo(&path)).await
}
#[tauri::command]
pub async fn agents_launch(
    request: crate::agents::LaunchRequest,
    state: tauri::State<'_, AgentsState>,
) -> Result<crate::agents::LaunchResult, String> {
    let a = agents(&state)?;
    blocking(move || a.launch(request)).await
}
#[tauri::command]
pub async fn agents_attach(id: String, state: tauri::State<'_, AgentsState>) -> Result<(), String> {
    let a = agents(&state)?;
    blocking(move || a.attach(&id)).await
}
#[tauri::command]
pub async fn agents_stop(
    id: String,
    state: tauri::State<'_, AgentsState>,
) -> Result<Vec<crate::agents::SessionView>, String> {
    let a = agents(&state)?;
    blocking(move || a.stop_session(&id)).await
}
#[tauri::command]
pub async fn agents_save_paste(
    launch_id: String,
    data: String,
    extension: String,
    state: tauri::State<'_, AgentsState>,
) -> Result<String, String> {
    let a = agents(&state)?;
    blocking(move || a.save_paste(&launch_id, &data, &extension)).await
}
