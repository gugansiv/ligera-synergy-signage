export function pairingCode(payload, origin) {
  let link;
  try {
    link = new URL(payload);
  } catch {
    return null;
  }
  if (
    link.origin !== origin ||
    link.pathname !== '/' ||
    link.search ||
    link.username ||
    link.password
  )
    return null;
  const code = new URLSearchParams(link.hash.slice(1)).get('connect');
  return /^[2-9A-HJ-NP-Z]{8}$/.test(code ?? '') ? code.slice(0, 4) + '-' + code.slice(4) : null;
}

export function attachCamera(form, origin) {
  const button = form.querySelector('[data-scan]'),
    video = form.querySelector('video');
  const status = form.querySelector('[data-scan-status]');
  let generation = 0,
    active = false,
    stream,
    timer;
  function stop(note = '') {
    generation++;
    active = false;
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    video.hidden = true;
    button.textContent = 'Scan QR code';
    status.textContent = note;
  }
  async function start() {
    if (active) {
      stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      stop('Camera access is unavailable. Enter the code shown on the TV.');
      return;
    }
    active = true;
    const run = ++generation;
    button.textContent = 'Cancel scan';
    status.textContent = 'Allow camera access to scan the TV.';
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 960 } },
      });
      if (run !== generation) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = media;
      video.srcObject = media;
      video.hidden = false;
      await video.play();
      const { default: decode } = await import('jsqr');
      if (run !== generation) return;
      const canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d', { willReadFrequently: true });
      status.textContent = 'Point the camera at the QR code on the TV.';
      function scan() {
        if (run !== generation) return;
        try {
          if (video.readyState >= 2 && video.videoWidth) {
            const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
            canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
            canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const qr = decode(pixels.data, pixels.width, pixels.height, {
              inversionAttempts: 'dontInvert',
            });
            if (qr) {
              const code = pairingCode(qr.data, origin);
              if (code) {
                form.elements.code.value = code;
                stop('Code scanned. Check it matches the TV before continuing.');
                return;
              }
              status.textContent = 'Scan the pairing QR code for this studio.';
            }
          }
          timer = setTimeout(scan, 200);
        } catch {
          stop('Could not read the camera. Try again or enter the TV code.');
        }
      }
      scan();
    } catch (e) {
      if (run === generation)
        stop(
          e.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access in your browser or enter the TV code.'
            : 'Camera unavailable. Try again or enter the TV code.'
        );
    }
  }
  const hide = () => {
    if (document.hidden && active) stop();
  };
  const leave = () => stop();
  button.onclick = start;
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('pagehide', leave);
  return () => {
    stop();
    button.onclick = null;
    document.removeEventListener('visibilitychange', hide);
    window.removeEventListener('pagehide', leave);
  };
}
