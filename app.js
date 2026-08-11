/* ═══════════════════════════════════════════════
   Hornok — Ambient Mountain-Road Radio
   Fixed embedded YouTube playlist player
   ═══════════════════════════════════════════════ */

// ──────────────────────────────────────────────
//  Config — Fixed playlist
// ──────────────────────────────────────────────
const PLAYLIST_ID = 'PLdMODpb5o2Z8';   // your YT Music playlist

// ──────────────────────────────────────────────
//  DOM
// ──────────────────────────────────────────────
const trackTitle  = document.getElementById('trackTitle');
const trackArtist = document.getElementById('trackArtist');
const albumArt    = document.getElementById('albumArt');
const playBtn     = document.getElementById('playBtn');
const playIconSvg = document.getElementById('playIconSvg');
const prevBtn     = document.getElementById('prevBtn');
const nextBtn     = document.getElementById('nextBtn');
const seekBar     = document.getElementById('seekBar');
const seekFill    = document.getElementById('seekFill');
const seekTime    = document.getElementById('seekTime');

// SVG paths
const SVG_PLAY  = '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"/>';
const SVG_PAUSE = '<rect x="5" y="4" width="4" height="16" rx="1"/><rect x="15" y="4" width="4" height="16" rx="1"/>';

// ──────────────────────────────────────────────
//  State
// ──────────────────────────────────────────────
let player       = null;
let isPlaying    = false;
let progressRAF  = null;
let isSeeking    = false;
let hasStarted   = false;

// ──────────────────────────────────────────────
//  YouTube IFrame API
// ──────────────────────────────────────────────
function loadYTAPI() {
  const tag   = document.createElement('script');
  tag.src     = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(tag);
}

window.onYouTubeIframeAPIReady = () => {
  player = new YT.Player('ytPlayer', {
    height: '1',
    width: '1',
    playerVars: {
      listType : 'playlist',
      list     : PLAYLIST_ID,
      autoplay : 1,
      controls : 0,
      modestbranding : 1,
      rel      : 0,
      showinfo : 0,
      fs       : 0,
      iv_load_policy : 3,
      disablekb: 1,
      playsinline: 1,
    },
    events: {
      onReady       : onPlayerReady,
      onStateChange : onStateChange,
      onError       : onError,
    },
  });
};

loadYTAPI();

// ──────────────────────────────────────────────
//  Player Events
// ──────────────────────────────────────────────
function onPlayerReady() {
  player.setVolume(80);
  player.playVideo();
  updateTrackInfo();
}

// Browsers may block autoplay until user interacts — this ensures playback starts on first click
function autoplayFallback() {
  if (player && !hasStarted) {
    player.playVideo();
  }
  document.removeEventListener('click', autoplayFallback);
  document.removeEventListener('touchstart', autoplayFallback);
}
document.addEventListener('click', autoplayFallback);
document.addEventListener('touchstart', autoplayFallback);

function onStateChange(e) {
  const s = e.data;

  if (s === YT.PlayerState.PLAYING) {
    isPlaying = true;
    hasStarted = true;
    setPlayIcon(true);
    albumArt.classList.add('spinning');
    updateTrackInfo();
    startProgressLoop();
  } else if (s === YT.PlayerState.PAUSED) {
    isPlaying = false;
    setPlayIcon(false);
    albumArt.classList.remove('spinning');
    stopProgressLoop();
  } else if (s === YT.PlayerState.ENDED) {
    isPlaying = false;
    setPlayIcon(false);
    albumArt.classList.remove('spinning');
    stopProgressLoop();
  } else if (s === YT.PlayerState.BUFFERING) {
    updateTrackInfo();
  }
}

function onError(e) {
  console.warn('YT error', e.data);
  setTimeout(() => { if (player) player.nextVideo(); }, 800);
}

// ──────────────────────────────────────────────
//  Track info
// ──────────────────────────────────────────────
function updateTrackInfo() {
  if (!player || !player.getVideoData) return;
  const d = player.getVideoData();
  if (d && d.title) {
    trackTitle.textContent  = d.title;
    trackArtist.textContent = d.author || 'Hornok radio';

    // Fetch lyrics when track changes
    if (d.video_id && d.video_id !== lastFetchedVid) {
      lastFetchedVid = d.video_id;
      fetchLyrics(d.title, d.author);
    }
  }
  // Update thumbnail
  const vid = d && d.video_id;
  if (vid) {
    albumArt.src = `https://img.youtube.com/vi/${vid}/hqdefault.jpg`;
  }
}

// ──────────────────────────────────────────────
//  Play / Pause icon
// ──────────────────────────────────────────────
function setPlayIcon(playing) {
  playIconSvg.innerHTML = playing ? SVG_PAUSE : SVG_PLAY;
  playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
}

// ──────────────────────────────────────────────
//  Progress / Seek loop
// ──────────────────────────────────────────────
function startProgressLoop() {
  stopProgressLoop();
  (function tick() {
    updateProgress();
    updateLyricsSync();
    progressRAF = requestAnimationFrame(tick);
  })();
}

function stopProgressLoop() {
  if (progressRAF) { cancelAnimationFrame(progressRAF); progressRAF = null; }
}

function updateProgress() {
  if (!player || !player.getCurrentTime || isSeeking) return;
  const cur = player.getCurrentTime() || 0;
  const dur = player.getDuration()    || 0;
  const pct = dur > 0 ? (cur / dur) * 100 : 0;

  seekFill.style.width = pct + '%';
  seekTime.textContent = fmtTime(cur) + ' / ' + fmtTime(dur);
}

// ──────────────────────────────────────────────
//  Controls
// ──────────────────────────────────────────────
playBtn.addEventListener('click', () => {
  if (!player) return;
  if (isPlaying) {
    player.pauseVideo();
  } else {
    player.playVideo();
  }
});

prevBtn.addEventListener('click', () => { if (player) player.previousVideo(); });
nextBtn.addEventListener('click', () => { if (player) player.nextVideo(); });

// ──────────────────────────────────────────────
//  Seek (click + drag)
// ──────────────────────────────────────────────
seekBar.addEventListener('mousedown', beginSeek);
seekBar.addEventListener('touchstart', beginSeek, { passive: false });

function beginSeek(e) {
  e.preventDefault();
  isSeeking = true;
  doSeek(e);
  const move = (ev) => doSeek(ev);
  const up   = ()   => {
    isSeeking = false;
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    document.removeEventListener('touchmove', move);
    document.removeEventListener('touchend', up);
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
  document.addEventListener('touchmove', move, { passive: false });
  document.addEventListener('touchend', up);
}

function doSeek(e) {
  const rect = seekBar.getBoundingClientRect();
  const x    = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
  const pct  = Math.max(0, Math.min(1, x / rect.width));
  seekFill.style.width = (pct * 100) + '%';

  if (player && player.getDuration) {
    const dur = player.getDuration() || 0;
    player.seekTo(pct * dur, true);
  }
}

// ──────────────────────────────────────────────
//  Keyboard shortcuts
// ──────────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

  switch (e.code) {
    case 'Space':
      e.preventDefault();
      playBtn.click();
      break;
    case 'ArrowRight':
      e.preventDefault();
      if (e.shiftKey) nextBtn.click();
      else if (player) player.seekTo(player.getCurrentTime() + 5, true);
      break;
    case 'ArrowLeft':
      e.preventDefault();
      if (e.shiftKey) prevBtn.click();
      else if (player) player.seekTo(Math.max(0, player.getCurrentTime() - 5), true);
      break;
    case 'ArrowUp':
      e.preventDefault();
      if (player) player.setVolume(Math.min(100, player.getVolume() + 5));
      break;
    case 'ArrowDown':
      e.preventDefault();
      if (player) player.setVolume(Math.max(0, player.getVolume() - 5));
      break;
  }
});

// ──────────────────────────────────────────────
//  Helpers
// ──────────────────────────────────────────────
function fmtTime(s) {
  const m   = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return m + ':' + String(sec).padStart(2, '0');
}

// ══════════════════════════════════════════════
//  MOOD / EFFECTS SYSTEM
// ══════════════════════════════════════════════

const fxCanvas   = document.getElementById('fxCanvas');
const fxCtx      = fxCanvas.getContext('2d');
const sunRays    = document.getElementById('sunRays');
const vhsOverlay = document.getElementById('vhsOverlay');
const moodToggle = document.getElementById('moodToggle');
const moodPanel  = document.getElementById('moodPanel');
const moodLabel  = document.getElementById('moodLabel');
const backdropImg = document.querySelector('.backdrop-img');

let currentMood = 'none';
let fxRAF       = null;
let fxParticles = [];

// Resize FX canvas
function resizeFx() {
  fxCanvas.width  = window.innerWidth;
  fxCanvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeFx);
resizeFx();

// ── Mood toggle ──────────────────────────────
moodToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  moodPanel.classList.toggle('open');
});

document.addEventListener('click', (e) => {
  if (!moodPanel.contains(e.target) && !moodToggle.contains(e.target)) {
    moodPanel.classList.remove('open');
  }
});

// ── Mood cards ───────────────────────────────
document.querySelectorAll('.mood-card').forEach((card) => {
  card.addEventListener('click', () => {
    const mood = card.dataset.mood;
    setMood(mood);
    document.querySelectorAll('.mood-card').forEach(c => c.classList.remove('active'));
    card.classList.add('active');
    moodPanel.classList.remove('open');
  });
});

// ── Set mood ─────────────────────────────────
function setMood(mood) {
  // Stop previous
  stopAllEffects();
  currentMood = mood;

  // Update label
  const names = { none: 'Clear', rain: 'Rain', drift: 'Drift', clouds: 'Mist', fireflies: 'Fireflies', leaves: 'Leaves', sunrays: 'Sun Rays', vhs: 'VHS' };
  moodLabel.textContent = names[mood] || 'Mood';

  // Start new
  switch (mood) {
    case 'rain':      startRain();      break;
    case 'drift':     startDrift();     break;
    case 'clouds':    startClouds();    break;
    case 'fireflies': startFireflies(); break;
    case 'leaves':    startLeaves();    break;
    case 'sunrays':   startSunRays();   break;
    case 'vhs':       startVHS();       break;
    default: break;
  }
}

function stopAllEffects() {
  if (fxRAF) { cancelAnimationFrame(fxRAF); fxRAF = null; }
  fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
  fxParticles = [];
  backdropImg.classList.remove('drift');
  sunRays.classList.remove('active');
  vhsOverlay.classList.remove('active');
}

// ══════════════════════════════════════════════
//  EFFECT: Rain
// ══════════════════════════════════════════════
function startRain() {
  const W = fxCanvas.width, H = fxCanvas.height;
  const count = Math.floor(W * 0.18);

  for (let i = 0; i < count; i++) {
    fxParticles.push({
      x: Math.random() * W,
      y: Math.random() * H,
      len: Math.random() * 18 + 8,
      speed: Math.random() * 6 + 4,
      opacity: Math.random() * 0.25 + 0.08,
      drift: Math.random() * 0.8 - 0.2,
    });
  }

  function draw() {
    fxCtx.clearRect(0, 0, W, H);
    fxParticles.forEach(p => {
      fxCtx.beginPath();
      fxCtx.moveTo(p.x, p.y);
      fxCtx.lineTo(p.x + p.drift * 2, p.y + p.len);
      fxCtx.strokeStyle = `rgba(200, 210, 220, ${p.opacity})`;
      fxCtx.lineWidth = 1;
      fxCtx.stroke();

      p.y += p.speed;
      p.x += p.drift;
      if (p.y > H) { p.y = -p.len; p.x = Math.random() * W; }
      if (p.x > W) p.x = 0;
      if (p.x < 0) p.x = W;
    });
    fxRAF = requestAnimationFrame(draw);
  }
  draw();
}

// ══════════════════════════════════════════════
//  EFFECT: Drift (slow background pan)
// ══════════════════════════════════════════════
function startDrift() {
  backdropImg.classList.add('drift');
}

// ══════════════════════════════════════════════
//  EFFECT: Clouds / Mist
// ══════════════════════════════════════════════
function startClouds() {
  const W = fxCanvas.width, H = fxCanvas.height;
  const count = 6;

  for (let i = 0; i < count; i++) {
    fxParticles.push({
      x: Math.random() * W * 1.5 - W * 0.25,
      y: Math.random() * H * 0.6 + H * 0.1,
      r: Math.random() * 200 + 120,
      speed: Math.random() * 0.3 + 0.1,
      opacity: Math.random() * 0.06 + 0.02,
    });
  }

  function draw() {
    fxCtx.clearRect(0, 0, W, H);
    fxParticles.forEach(p => {
      const grad = fxCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      grad.addColorStop(0, `rgba(220, 225, 230, ${p.opacity})`);
      grad.addColorStop(1, 'transparent');
      fxCtx.fillStyle = grad;
      fxCtx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);

      p.x += p.speed;
      if (p.x - p.r > W) { p.x = -p.r; p.y = Math.random() * H * 0.6 + H * 0.1; }
    });
    fxRAF = requestAnimationFrame(draw);
  }
  draw();
}

// ══════════════════════════════════════════════
//  EFFECT: Fireflies
// ══════════════════════════════════════════════
function startFireflies() {
  const W = fxCanvas.width, H = fxCanvas.height;
  const count = 40;

  for (let i = 0; i < count; i++) {
    fxParticles.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 2.5 + 1,
      vx: (Math.random() - 0.5) * 0.4,
      vy: (Math.random() - 0.5) * 0.4,
      phase: Math.random() * Math.PI * 2,
      speed: Math.random() * 0.02 + 0.008,
    });
  }

  let t = 0;
  function draw() {
    fxCtx.clearRect(0, 0, W, H);
    t++;
    fxParticles.forEach(p => {
      const glow = (Math.sin(t * p.speed + p.phase) + 1) / 2;
      const alpha = glow * 0.7 + 0.1;

      // Outer glow
      const grad = fxCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 8);
      grad.addColorStop(0, `rgba(255, 240, 150, ${alpha * 0.35})`);
      grad.addColorStop(1, 'transparent');
      fxCtx.fillStyle = grad;
      fxCtx.fillRect(p.x - p.r * 8, p.y - p.r * 8, p.r * 16, p.r * 16);

      // Core
      fxCtx.beginPath();
      fxCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      fxCtx.fillStyle = `rgba(255, 245, 180, ${alpha})`;
      fxCtx.fill();

      p.x += p.vx;
      p.y += p.vy;
      // Gentle wander
      p.vx += (Math.random() - 0.5) * 0.05;
      p.vy += (Math.random() - 0.5) * 0.05;
      p.vx *= 0.99;
      p.vy *= 0.99;
      // Wrap
      if (p.x < -20) p.x = W + 20;
      if (p.x > W + 20) p.x = -20;
      if (p.y < -20) p.y = H + 20;
      if (p.y > H + 20) p.y = -20;
    });
    fxRAF = requestAnimationFrame(draw);
  }
  draw();
}

// ══════════════════════════════════════════════
//  EFFECT: Falling Leaves
// ══════════════════════════════════════════════
function startLeaves() {
  const W = fxCanvas.width, H = fxCanvas.height;
  const count = 25;
  const colors = [
    'rgba(80, 140, 60, 0.6)',
    'rgba(120, 160, 50, 0.5)',
    'rgba(60, 120, 40, 0.5)',
    'rgba(150, 130, 40, 0.4)',
    'rgba(100, 150, 70, 0.5)',
  ];

  for (let i = 0; i < count; i++) {
    fxParticles.push({
      x: Math.random() * W,
      y: Math.random() * -H,
      size: Math.random() * 8 + 4,
      speedY: Math.random() * 1.2 + 0.4,
      speedX: Math.random() * 0.6 + 0.2,
      rot: Math.random() * 360,
      rotSpeed: (Math.random() - 0.5) * 2,
      sway: Math.random() * 2 + 1,
      swaySpeed: Math.random() * 0.02 + 0.01,
      phase: Math.random() * Math.PI * 2,
      color: colors[Math.floor(Math.random() * colors.length)],
    });
  }

  let t = 0;
  function draw() {
    fxCtx.clearRect(0, 0, W, H);
    t++;
    fxParticles.forEach(p => {
      fxCtx.save();
      const swayX = Math.sin(t * p.swaySpeed + p.phase) * p.sway;
      fxCtx.translate(p.x + swayX, p.y);
      fxCtx.rotate((p.rot * Math.PI) / 180);

      // Leaf shape (ellipse)
      fxCtx.beginPath();
      fxCtx.ellipse(0, 0, p.size, p.size * 0.45, 0, 0, Math.PI * 2);
      fxCtx.fillStyle = p.color;
      fxCtx.fill();

      // Leaf vein
      fxCtx.beginPath();
      fxCtx.moveTo(-p.size, 0);
      fxCtx.lineTo(p.size, 0);
      fxCtx.strokeStyle = 'rgba(40, 80, 30, 0.3)';
      fxCtx.lineWidth = 0.5;
      fxCtx.stroke();

      fxCtx.restore();

      p.y += p.speedY;
      p.x += p.speedX;
      p.rot += p.rotSpeed;

      if (p.y > H + 20) {
        p.y = -20;
        p.x = Math.random() * W;
      }
    });
    fxRAF = requestAnimationFrame(draw);
  }
  draw();
}

// ══════════════════════════════════════════════
//  EFFECT: Sun Rays (CSS-driven)
// ══════════════════════════════════════════════
function startSunRays() {
  sunRays.classList.add('active');
}

// ══════════════════════════════════════════════
//  EFFECT: VHS (CSS-driven)
// ══════════════════════════════════════════════
function startVHS() {
  vhsOverlay.classList.add('active');
}

// ── Default mood on load ─────────────────────
setMood('none');

// ══════════════════════════════════════════════
//  LYRICS / SUBTITLES SYSTEM
//  Priority: YouTube captions → LRCLIB fallback
// ══════════════════════════════════════════════

const lyricsScroll = document.getElementById('lyricsScroll');
const lyricsStatus = document.getElementById('lyricsStatus');

let syncedLyrics    = [];   // [{time, end, text}]
let plainLyrics     = '';
let lyricsMode      = 'none'; // 'synced' | 'plain' | 'none'
let currentLyricIdx = -1;
let lastFetchedVid  = '';

// Invidious instances to try (public, CORS-friendly)
const INVIDIOUS = [
  'https://inv.nadeko.net',
  'https://invidious.fdn.fr',
  'https://iv.datura.network',
  'https://invidious.protokolla.fi',
];

// ── Main entry — called when track changes ───
async function fetchLyrics(title, artist) {
  const vid = player && player.getVideoData ? player.getVideoData().video_id : '';
  if (!vid) return;

  // Reset
  syncedLyrics = [];
  plainLyrics = '';
  lyricsMode = 'none';
  currentLyricIdx = -1;
  lyricsScroll.innerHTML = '';
  lyricsStatus.textContent = '♪ searching subtitles…';

  // 1️⃣  Try YouTube captions (via Invidious)
  const ytCaptions = await fetchYouTubeCaptions(vid);
  if (ytCaptions && ytCaptions.length > 0) {
    syncedLyrics = ytCaptions;
    lyricsMode = 'synced';
    renderSyncedLyrics();
    lyricsStatus.textContent = '';
    return;
  }

  // 2️⃣  Fallback: LRCLIB
  lyricsStatus.textContent = '♪ trying lyrics database…';
  const lrcResult = await fetchFromLRCLIB(title, artist);
  if (lrcResult) return;

  lyricsStatus.textContent = '♪ no subtitles found';
}

// ══════════════════════════════════════════════
//  SOURCE 1: YouTube Captions via Invidious
// ══════════════════════════════════════════════
async function fetchYouTubeCaptions(videoId) {
  for (const base of INVIDIOUS) {
    try {
      // Get caption track list
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const listRes = await fetch(
        `${base}/api/v1/captions/${videoId}`,
        { signal: controller.signal }
      );
      clearTimeout(timeout);
      if (!listRes.ok) continue;

      const data = await listRes.json();
      if (!data.captions || data.captions.length === 0) continue;

      // Pick best track: prefer Hindi → English → first available
      const track =
        data.captions.find(c => c.languageCode === 'hi') ||
        data.captions.find(c => c.languageCode === 'en') ||
        data.captions.find(c => c.languageCode.startsWith('en')) ||
        data.captions[0];

      if (!track) continue;

      // Fetch the actual VTT content
      // The URL is relative to the Invidious instance
      let captionUrl = track.url;
      if (captionUrl.startsWith('/')) captionUrl = base + captionUrl;

      const ctrl2 = new AbortController();
      const t2 = setTimeout(() => ctrl2.abort(), 5000);
      const vttRes = await fetch(captionUrl, { signal: ctrl2.signal });
      clearTimeout(t2);
      if (!vttRes.ok) continue;

      const vttText = await vttRes.text();
      const parsed = parseVTT(vttText);

      if (parsed.length > 0) return parsed;
    } catch (e) {
      // Try next instance
      continue;
    }
  }
  return null;
}

// ── Parse WebVTT / SRT ───────────────────────
function parseVTT(vtt) {
  const lines = vtt.split('\n');
  const cues = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();

    // Look for timestamp lines: "00:01:23.456 --> 00:01:25.789"
    const tsMatch = line.match(
      /(\d{1,2}:)?(\d{2}):(\d{2})[.,](\d{3})\s*-->\s*(\d{1,2}:)?(\d{2}):(\d{2})[.,](\d{3})/
    );

    if (tsMatch) {
      const startH = tsMatch[1] ? parseInt(tsMatch[1]) : 0;
      const startM = parseInt(tsMatch[2]);
      const startS = parseInt(tsMatch[3]);
      const startMs = parseInt(tsMatch[4]);
      const endH = tsMatch[5] ? parseInt(tsMatch[5]) : 0;
      const endM = parseInt(tsMatch[6]);
      const endS = parseInt(tsMatch[7]);
      const endMs = parseInt(tsMatch[8]);

      const start = startH * 3600 + startM * 60 + startS + startMs / 1000;
      const end = endH * 3600 + endM * 60 + endS + endMs / 1000;

      // Collect text lines until blank line
      i++;
      let text = '';
      while (i < lines.length && lines[i].trim() !== '') {
        const t = lines[i].trim()
          .replace(/<[^>]+>/g, '')  // Strip HTML tags
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&nbsp;/g, ' ');
        if (t) text += (text ? ' ' : '') + t;
        i++;
      }

      if (text) {
        // Deduplicate consecutive identical lines
        if (cues.length === 0 || cues[cues.length - 1].text !== text) {
          cues.push({ time: start, end, text });
        } else {
          // Extend the previous cue's end time
          cues[cues.length - 1].end = end;
        }
      }
    }
    i++;
  }

  return cues;
}

// ══════════════════════════════════════════════
//  SOURCE 2: LRCLIB Fallback
// ══════════════════════════════════════════════
async function fetchFromLRCLIB(title, artist) {
  if (!title) return false;

  let cleanTitle = title
    .replace(/\(official\s*(music\s*)?video\)/gi, '')
    .replace(/\(official\s*audio\)/gi, '')
    .replace(/\(lyric(s)?\s*video\)/gi, '')
    .replace(/\[.*?\]/g, '')
    .replace(/\|.*$/, '')
    .replace(/ft\.?.*$/i, '')
    .replace(/feat\.?.*$/i, '')
    .replace(/\s*-\s*$/, '')
    .trim();

  let cleanArtist = (artist || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .trim();

  try {
    let results = await searchLRCLIB(cleanTitle, cleanArtist);
    if (!results || results.length === 0) {
      results = await searchLRCLIB(cleanTitle, '');
    }

    if (results && results.length > 0) {
      const synced = results.find(r => r.syncedLyrics);
      const plain  = results.find(r => r.plainLyrics);
      const best   = synced || plain;

      if (best && best.syncedLyrics) {
        syncedLyrics = parseLRC(best.syncedLyrics);
        lyricsMode = 'synced';
        renderSyncedLyrics();
        lyricsStatus.textContent = '';
        return true;
      } else if (best && best.plainLyrics) {
        plainLyrics = best.plainLyrics;
        lyricsMode = 'plain';
        renderPlainLyrics();
        lyricsStatus.textContent = '';
        return true;
      }
    }
  } catch (e) {
    console.warn('LRCLIB error:', e);
  }
  return false;
}

async function searchLRCLIB(title, artist) {
  const params = new URLSearchParams();
  const q = [title, artist].filter(Boolean).join(' ');
  params.set('q', q);

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 4000);
  const res = await fetch(`https://lrclib.net/api/search?${params.toString()}`, { signal: ctrl.signal });
  clearTimeout(t);
  if (!res.ok) return [];
  return await res.json();
}

// ── Parse LRC format ─────────────────────────
function parseLRC(lrc) {
  const lines = lrc.split('\n');
  const parsed = [];

  for (const line of lines) {
    const match = line.match(/^\[(\d+):(\d+)(?:\.(\d+))?\]\s*(.*)/);
    if (match) {
      const min  = parseInt(match[1], 10);
      const sec  = parseInt(match[2], 10);
      const ms   = match[3] ? parseInt(match[3].padEnd(3, '0').slice(0, 3), 10) : 0;
      const time = min * 60 + sec + ms / 1000;
      const text = match[4].trim();
      if (text) parsed.push({ time, text });
    }
  }
  return parsed.sort((a, b) => a.time - b.time);
}

// ── Render synced lyrics ─────────────────────
function renderSyncedLyrics() {
  lyricsScroll.innerHTML = syncedLyrics.map((l, i) =>
    `<p class="lyric-line" data-idx="${i}">${escHtml(l.text)}</p>`
  ).join('');
}

// ── Render plain lyrics ──────────────────────
function renderPlainLyrics() {
  const lines = plainLyrics.split('\n').filter(l => l.trim());
  lyricsScroll.innerHTML = lines.map(l =>
    `<p class="lyric-line near">${escHtml(l)}</p>`
  ).join('');
}

// ── Sync highlight with playback ─────────────
function updateLyricsSync() {
  if (lyricsMode !== 'synced' || syncedLyrics.length === 0) return;
  if (!player || !player.getCurrentTime) return;

  const cur = player.getCurrentTime() || 0;

  // Binary-ish search for current line
  let idx = -1;
  for (let i = syncedLyrics.length - 1; i >= 0; i--) {
    if (cur >= syncedLyrics[i].time) {
      idx = i;
      break;
    }
  }

  if (idx === currentLyricIdx) return;
  currentLyricIdx = idx;

  const allLines = lyricsScroll.querySelectorAll('.lyric-line');
  allLines.forEach((el, i) => {
    el.classList.remove('active', 'near');
    if (i === idx) {
      el.classList.add('active');
    } else if (Math.abs(i - idx) <= 2) {
      el.classList.add('near');
    }
  });

  // Scroll active line into view
  if (idx >= 0 && allLines[idx]) {
    allLines[idx].scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function escHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}
