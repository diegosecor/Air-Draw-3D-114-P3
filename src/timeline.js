/**
 * Timeline panel for a loaded video: play / pause, a scrubber, playback
 * speed, and a chart of how fast the tracked point moves along the video
 * (from motion.js), with a playhead showing where the video is now.
 */
export function createTimeline(video, { onSeek }) {
  const panel = document.getElementById('timeline');
  const playButton = document.getElementById('tl-play');
  const timeLabel = document.getElementById('tl-time');
  const scrub = document.getElementById('tl-scrub');
  const speed = document.getElementById('tl-speed');
  const peakLabel = document.getElementById('tl-peak');
  const chart = document.getElementById('tl-chart');
  const ctx = chart.getContext('2d');

  let motion = null;
  let scrubbing = false;
  // The interface colour is fixed (see style.css), so read it once.
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff6a1f';

  /** Some files never report their length; then seeking and the chart are switched off. */
  const lengthKnown = () => Number.isFinite(video.duration) && video.duration > 0;

  const format = (seconds) => {
    if (!Number.isFinite(seconds)) return '--:--';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  /** Jump to a fraction (0..1) of the video. */
  function seekTo(fraction) {
    if (!lengthKnown()) return;
    video.currentTime = Math.min(1, Math.max(0, fraction)) * video.duration;
    onSeek();
  }

  playButton.addEventListener('click', () => {
    // play() returns a promise that can reject (e.g. the source was removed); ignore that.
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  });

  scrub.addEventListener('input', () => {
    scrubbing = true;
    seekTo(Number(scrub.value) / 1000);
  });
  scrub.addEventListener('change', () => {
    scrubbing = false;
  });

  speed.addEventListener('change', () => {
    video.playbackRate = Number(speed.value);
  });

  // Clicking the chart jumps to that moment of the video.
  chart.addEventListener('click', (event) => {
    const rect = chart.getBoundingClientRect();
    seekTo((event.clientX - rect.left) / rect.width);
  });

  function drawChart() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = chart.clientWidth;
    const h = chart.clientHeight;
    if (chart.width !== w * ratio || chart.height !== h * ratio) {
      chart.width = w * ratio;
      chart.height = h * ratio;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const bins = motion?.bins() ?? [];
    const peak = motion?.peak().speed || 0;
    if (!lengthKnown()) {
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = '10px ui-monospace, Consolas, monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText('This file does not report its length: chart and seeking are off', 6, h / 2);
      return;
    }
    if (peak > 0) {
      const barWidth = w / bins.length;
      ctx.fillStyle = accent;
      bins.forEach((value, i) => {
        const barHeight = (value / peak) * (h - 4);
        ctx.fillRect(i * barWidth, h - barHeight, Math.max(1, barWidth - 0.5), barHeight);
      });
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = '10px ui-monospace, Consolas, monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText('Motion chart fills in as the video plays with drawing points selected', 6, h / 2);
    }

    // Playhead.
    const x = (video.currentTime / video.duration) * w;
    ctx.fillStyle = '#fff';
    ctx.fillRect(x - 0.5, 0, 1, h);
  }

  return {
    show(nextMotion) {
      motion = nextMotion;
      speed.value = '1';
      video.playbackRate = 1;
      panel.hidden = false;
    },
    hide() {
      motion = null;
      panel.hidden = true;
    },
    /** Call every frame while a video is loaded. */
    update() {
      if (panel.hidden || !motion) return;
      playButton.textContent = video.paused ? '▶' : '❚❚';
      const label = `${format(video.currentTime)} / ${format(video.duration)}`;
      if (timeLabel.textContent !== label) timeLabel.textContent = label;
      scrub.disabled = !lengthKnown();
      if (!scrubbing && lengthKnown()) scrub.value = String(Math.round((video.currentTime / video.duration) * 1000) || 0);
      const { speed: peakSpeed, time } = motion.peak();
      const peakText = peakSpeed > 0 ? `PEAK ${peakSpeed.toFixed(1)} u/s @ ${format(time)}` : '';
      if (peakLabel.textContent !== peakText) peakLabel.textContent = peakText;
      drawChart();
    },
  };
}
