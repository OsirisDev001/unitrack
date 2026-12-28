import { $ } from "./dom.js";

export function phoneView(themes, supported, error) {
  const panel = $("#phone-card");
  const live = $("#lesson-live"), liveSettings = $("#lesson-live-settings");
  const alarms = $("#lesson-alarm-settings");
  window.addEventListener("unitrack-alarms", () => alarms.classList.remove("hidden"));
  const notify = $("#grade-notify"), direct = $("#direct-network");
  return {
    error,
    show(settings) {
      panel.classList.toggle("hidden", !supported);
      live.checked = !!settings.lessonLive;
      $("#lesson-options").classList.toggle("hidden", !live.checked);
      notify.checked = !!settings.gradeNotify;
      direct.checked = !!settings.directNetwork;
    },
    busy(value) { live.disabled = notify.disabled = direct.disabled = value; },
    onChange(handler, configure, configureAlarms) {
      live.onchange = () => handler("lessonLive", live.checked);
      liveSettings.onclick = configure;
      alarms.onclick = configureAlarms;
      notify.onchange = () => handler("gradeNotify", notify.checked);
      direct.onchange = () => handler("directNetwork", direct.checked);
    },
    palette() {
      const id = document.documentElement.dataset.theme || "lilac";
      const [, , , bg, accent] = themes.find((t) => t[0] === id) || themes[1];
      const color = (hex) => parseInt(hex.slice(1), 16) | 0xff000000;
      const light = id.startsWith("light");
      return {
        bg: color(bg), accent: color(accent),
        text: color(light ? "#201a2a" : "#faf7ff"),
        muted: color(light ? "#5d5766" : "#bab4c6"),
      };
    },
  };
}
