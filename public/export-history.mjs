import { formatTime } from "./video-utils.mjs";

const results = document.getElementById("result");
const list = document.getElementById("exports");
const template = document.getElementById("export-template");
let sequence = 0;

function warnOnLeave(event) {
    event.preventDefault();
    event.returnValue = true;
}

function updateWarning() {
    if (list.querySelector(".unsaved:not([hidden])")) {
        window.addEventListener("beforeunload", warnOnLeave);
    } else {
        window.removeEventListener("beforeunload", warnOnLeave);
    }
}

function setupSharing(row, file, markSaved) {
    const share = row.querySelector(".share");
    const error = row.querySelector("[role=alert]");
    const data = { files: [file], text: "Cropped using " + location.href };
    try {
        if (!navigator.share || !navigator.canShare?.(data)) return;
    } catch {
        // A blocked share API should never prevent downloading the result.
        return;
    }
    share.hidden = false;
    share.onclick = async () => {
        error.textContent = "";
        try {
            await navigator.share(data);
            markSaved();
        } catch (reason) {
            if (reason.name !== "AbortError")
                error.textContent = "Could not share. Download the video instead.";
        }
    };
}

// A row owns its validated object URL until the user deletes the export.
export function publish(file, video) {
    const row = template.content.firstElementChild.cloneNode(true);
    const toggle = row.querySelector(".toggle");
    const download = row.querySelector(".download");
    const remove = row.querySelector(".delete");
    const unsaved = row.querySelector(".unsaved");
    const previewUrl = video.src;
    const url = previewUrl.split("#")[0];
    const number = ++sequence;
    const name = "Export " + number + " · " + file.name;
    for (const action of [download, remove, row.querySelector(".share")]) {
        action.setAttribute("aria-label", action.textContent + " export " + number);
    }
    row.setAttribute("aria-label", name);
    row.querySelector(".filename").textContent = name;
    row.querySelector(".metadata").textContent =
        video.videoWidth + " × " + video.videoHeight + " · " + formatTime(video.duration);
    video.id = "preview-" + number;
    video.setAttribute("aria-label", "Preview of " + name);
    toggle.setAttribute("aria-controls", video.id);
    row.append(video);

    let position = 0;
    toggle.onclick = () => {
        if (video.hidden) {
            video.src = previewUrl;
            if (position) video.currentTime = position;
        } else {
            // Release the decoder while keeping the original File available.
            video.pause();
            position = video.currentTime;
            video.removeAttribute("src");
            video.load();
        }
        video.hidden = !video.hidden;
        toggle.setAttribute("aria-expanded", String(!video.hidden));
    };

    download.href = url;
    download.download = file.name;
    function markSaved() {
        unsaved.hidden = true;
        updateWarning();
    }
    // Browsers expose the download request, not its eventual disk write.
    download.onclick = markSaved;
    setupSharing(row, file, markSaved);
    remove.onclick = () => {
        if (
            !unsaved.hidden &&
            !window.confirm(
                "Delete " + name + "? You haven’t downloaded or shared it. This cannot be undone.",
            )
        )
            return;
        const neighbor = row.nextElementSibling || row.previousElementSibling;
        video.pause();
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
        row.remove();
        results.hidden = !list.childElementCount;
        updateWarning();
        const fallback =
            document.querySelector("#editor:not([hidden]) .actions button:not([hidden]):enabled") ||
            document.getElementById("input");
        (neighbor?.querySelector(".toggle") || fallback).focus();
    };

    for (const open of list.querySelectorAll('.toggle[aria-expanded="true"]')) open.click();
    list.prepend(row);
    results.hidden = false;
    updateWarning();
    toggle.focus({ preventScroll: true });
    results.scrollIntoView({ block: "start" });
}
