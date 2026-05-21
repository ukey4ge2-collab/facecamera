const videoElement = document.getElementById('input-video');
const canvasElement = document.getElementById('output-canvas');
const canvasCtx = canvasElement.getContext('2d');
const startBtn = document.getElementById('start-btn');
const snapBtn = document.getElementById('snap-btn');
const switchBtn = document.getElementById('switch-btn'); // 追加
const saveBtn = document.getElementById('save-btn');
const itemSelector = document.getElementById('item-selector');
const downloadLink = document.getElementById('download-link');

// --- 1. アイテム定義と設定 ---
const items = {
  hat:  { category: 'hat', count: 2, offset: { x: 0, y: -0.6 } },
  mask: { category: 'mask', count: 5, offset: { x: 0, y: 0 } },
  long: { category: 'long', count: 2, offset: { x: 0, y: 0.1 } }
};

let currentMask = null;
let isCameraActive = false;
let localStream = null;
let currentFacingMode = 'user'; // 'user'は内側、'environment'は外側

// --- 2. PNG画像のプリロード ---
const preloadedImages = {};
function preloadItems() {
  for (const key in items) {
    const config = items[key];
    for (let i = 1; i <= config.count; i++) {
      const img = new Image();
      const id = `${config.category}${i}`;
      img.src = `images/${id}.png`;
      preloadedImages[id] = img;
      
      const thumb = document.createElement('img');
      thumb.src = img.src;
      thumb.className = 'item-thumb';
      thumb.onclick = (e) => selectItem(id, config, e.target);
      itemSelector.appendChild(thumb);
    }
  }
}
preloadItems();

function selectItem(id, config, targetElement) {
  document.querySelectorAll('.item-thumb').forEach(el => el.classList.remove('selected'));
  if (targetElement) {
    targetElement.classList.add('selected');
  }
  currentMask = { img: preloadedImages[id], ...config };
}

// --- 3. MediaPipe Face Meshの設定 ---
const faceMesh = new FaceMesh({locateFile: (file) => {
  return `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`;
}});
faceMesh.setOptions({
  maxNumFaces: 1,
  refineLandmarks: true,
  minDetectionConfidence: 0.5,
  minTrackingConfidence: 0.5
});
faceMesh.onResults(onResults);

function onResults(results) {
  canvasCtx.save();
  canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
  canvasCtx.drawImage(results.image, 0, 0, canvasElement.width, canvasElement.height);

  if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0 && currentMask) {
    const landmarks = results.multiFaceLandmarks[0];
    const img = currentMask.img;
    const w = canvasElement.width;
    const h = canvasElement.height;

    let centerX, centerY, scaleRef;

    if (currentMask.category === 'hat') {
      centerX = landmarks[10].x * w;
      centerY = landmarks[10].y * h;
      scaleRef = Math.hypot(landmarks[127].x - landmarks[356].x, landmarks[127].y - landmarks[356].y) * w;
    } else if (currentMask.category === 'mask') {
      centerX = landmarks[1].x * w;
      centerY = landmarks[1].y * h;
      scaleRef = Math.hypot(landmarks[234].x - landmarks[454].x, landmarks[234].y - landmarks[454].y) * w;
    } else if (currentMask.category === 'long') {
      centerX = landmarks[152].x * w;
      centerY = landmarks[152].y * h;
      scaleRef = Math.hypot(landmarks[172].x - landmarks[397].x, landmarks[172].y - landmarks[397].y) * w;
    }

    const maskWidth = scaleRef * 1.5;
    const maskHeight = maskWidth * (img.height / img.width);
    const drawX = centerX - (maskWidth / 2) + (currentMask.offset.x * scaleRef);
    const drawY = centerY - (maskHeight / 2) + (currentMask.offset.y * scaleRef);

    canvasCtx.drawImage(img, drawX, drawY, maskWidth, maskHeight);
  }
  canvasCtx.restore();
}

// --- 4. カメラ起動＆ループ処理 ---
async function startCamera() {
  try {
    // すでに動いているカメラがあれば一度完全に止める（これがないと切り替えでバグります）
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
    }

    // 指定された向き（内 or 外）でカメラを起動
    localStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: currentFacingMode }
    });
    videoElement.srcObject = localStream;
    videoElement.play();

    isCameraActive = true;
    startBtn.style.display = 'none';
    snapBtn.style.display = 'inline-block';
    switchBtn.style.display = 'inline-block'; // 切り替えボタンを表示

    videoElement.onloadedmetadata = () => {
      canvasElement.width = videoElement.videoWidth;
      canvasElement.height = videoElement.videoHeight;
      tick(); 
    };
  } catch (err) {
    alert("カメラの起動に失敗しました: " + err.message);
  }
}

async function tick() {
  if (!isCameraActive) return;
  if (videoElement.readyState === videoElement.HAVE_CURRENT_DATA || videoElement.readyState === videoElement.HAVE_ENOUGH_DATA) {
    await faceMesh.send({image: videoElement});
  }
  requestAnimationFrame(tick);
}

startBtn.onclick = () => {
  startCamera();
};

// --- カメラ切り替えボタンの処理 ---
switchBtn.onclick = () => {
  // 今が内向きなら外向きに、外向きなら内向きに設定を反転させる
  currentFacingMode = (currentFacingMode === 'user') ? 'environment' : 'user';
  
  // カメラが起動中なら、新しい設定で再起動する
  if (isCameraActive) {
    startCamera();
  }
};

// --- 5. 撮影と保存 ---
snapBtn.onclick = () => {
  if (isCameraActive) {
    videoElement.pause(); 
    isCameraActive = false;
    snapBtn.innerText = '撮り直す';
    saveBtn.style.display = 'inline-block';
    switchBtn.style.display = 'none'; // 撮影中は切り替えを隠す
  } else {
    videoElement.play();
    isCameraActive = true;
    tick();
    snapBtn.innerText = '撮影';
    saveBtn.style.display = 'none';
    switchBtn.style.display = 'inline-block';
  }
};

saveBtn.onclick = () => {
  const dataUrl = canvasElement.toDataURL('image/png');
  downloadLink.href = dataUrl;
  downloadLink.download = `ai-makeup-${Date.now()}.png`;
  downloadLink.click();
};