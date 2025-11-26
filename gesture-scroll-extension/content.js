// --- 在 content.js 顶部添加/更新变量 ---
let lastVideoActionTime = 0; // 视频控制冷却时间
const VIDEO_COOLDOWN = 2000; // 视频操作间隔2秒，防止频繁触发

// ... (initUI, startAI 等函数保持不变) ...

// --- 替换原有的 onResults 函数 ---
function onResults(results, statusSpan) {
    if (!isActive) return;

    canvasCtx.save();
    canvasCtx.clearRect(0, 0, 320, 240);
    canvasCtx.drawImage(results.image, 0, 0, 320, 240);

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const landmarks = results.multiHandLandmarks[0];
        
        // 绘制骨架
        drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, {color: '#00FF00', lineWidth: 2});
        drawLandmarks(canvasCtx, landmarks, {color: '#FF0000', lineWidth: 1});

        // --- 新增：手指状态检测 ---
        const fingersStatus = getFingersStatus(landmarks);
        const fingersUpCount = fingersStatus.filter(isUp => isUp).length;

        const now = Date.now();

        // --- 逻辑分支 ---

        // 1. 🖐️ 五指张开 -> 继续播放 (Open Palm)
        // 容错：只要有4根或5根手指伸直，就认为是张开
        if (fingersUpCount >= 4) {
            if (now - lastVideoActionTime > VIDEO_COOLDOWN) {
                const success = controlVideo('play');
                if (success) {
                    statusSpan.innerText = "▶️ 播放视频";
                    statusSpan.className = "status-badge status-up"; // 借用绿色样式
                    lastVideoActionTime = now;
                } else {
                    statusSpan.innerText = "🖐️ 张开 (无视频)";
                }
            }
            canvasCtx.restore();
            return; // 做了视频操作就不滚动了
        }

        // 2. ✊ 握拳 -> 暂停视频 (Fist)
        // 容错：0根或1根手指伸直（有时候大拇指可能判定不准），视为握拳
        if (fingersUpCount === 0 || (fingersUpCount === 1 && fingersStatus[0])) { // 或者是仅大拇指伸直
            if (now - lastVideoActionTime > VIDEO_COOLDOWN) {
                const success = controlVideo('pause');
                if (success) {
                    statusSpan.innerText = "⏸️ 暂停视频";
                    statusSpan.className = "status-badge status-down"; // 借用红色样式
                    lastVideoActionTime = now;
                } else {
                    statusSpan.innerText = "✊ 握拳 (无视频)";
                }
            }
            canvasCtx.restore();
            return; // 做了视频操作就不滚动了
        }

        // 3. ☝️ 单指滚动 (原有逻辑)
        // 严格模式：必须是食指伸直(index=1)，且中指(index=2)、无名指(3)、小指(4)是弯曲的
        const isScrollGesture = fingersStatus[1] && !fingersStatus[2] && !fingersStatus[3] && !fingersStatus[4];

        if (isScrollGesture) {
            const indexTip = landmarks[8];
            const indexPIP = landmarks[6];
            const wrist = landmarks[0];
            const middleMCP = landmarks[9];

            // 距离系数 (越近越快)
            const dist = Math.sqrt(Math.pow(middleMCP.x - wrist.x, 2) + Math.pow(middleMCP.y - wrist.y, 2));
            const speedMultiplier = Math.max(1, dist * 15);

            if (now - lastScrollTime > 100) { // 滚动防抖 100ms
                const scrollStep = 20 * speedMultiplier;

                if (indexTip.y < indexPIP.y - 0.04) {
                    statusSpan.innerText = "⬆️ 向上滚动";
                    statusSpan.className = "status-badge status-up";
                    window.scrollBy({ top: -scrollStep, behavior: 'auto' });
                    lastScrollTime = now;
                } else if (indexTip.y > indexPIP.y + 0.04) {
                    statusSpan.innerText = "⬇️ 向下滚动";
                    statusSpan.className = "status-badge status-down";
                    window.scrollBy({ top: scrollStep, behavior: 'auto' });
                    lastScrollTime = now;
                } else {
                    statusSpan.innerText = "☝️ 滚动模式";
                    statusSpan.className = "status-badge";
                }
            }
        } else {
            // 其他未知手势
            statusSpan.innerText = "✋ 待机";
            statusSpan.className = "status-badge";
        }
    }
    canvasCtx.restore();
}

// --- 新增辅助函数 ---

// 判断5根手指的状态，返回布尔数组 [Thumb, Index, Middle, Ring, Pinky]
function getFingersStatus(landmarks) {
    const status = [];
    
    // 1. 大拇指 (Thumb): 比较指尖(4)和指关节(3)的X坐标（假设右手，左手可能相反，这里用距离判断更通用）
    // 简化版：大拇指指尖 到 小指根部(17) 的距离 > 大拇指关节(2) 到 小指根部(17) 的距离
    // 或者简单判断 x 坐标差异。这里使用简单的 X 轴判断（假设手掌垂直）
    if (landmarks[4].x < landmarks[3].x && landmarks[5].x < landmarks[17].x) {
         // 右手手心朝前逻辑，暂且简化处理，大拇指不准没关系，主要靠其他4指
         status.push(true); 
    } else {
        // 更通用的判定：看大拇指指尖(4)是否在食指根部(5)的"外侧"
        // 这里为了代码简单，暂时根据Y轴判断大拇指（如果手竖着放）
        status.push(landmarks[4].y < landmarks[3].y);
    }

    // 2. 食指 (Index) - 8 vs 6
    status.push(landmarks[8].y < landmarks[6].y);
    
    // 3. 中指 (Middle) - 12 vs 10
    status.push(landmarks[12].y < landmarks[10].y);
    
    // 4. 无名指 (Ring) - 16 vs 14
    status.push(landmarks[16].y < landmarks[14].y);
    
    // 5. 小指 (Pinky) - 20 vs 18
    status.push(landmarks[20].y < landmarks[18].y);

    return status;
}

// 控制页面上的视频
function controlVideo(action) {
    const videos = document.querySelectorAll('video');
    if (videos.length === 0) return false;

    let hasActed = false;
    videos.forEach(video => {
        // 只控制可见的或者正在播放的视频
        if (action === 'play') {
            video.play().catch(e => console.log("Auto-play blocked", e));
            hasActed = true;
        } else if (action === 'pause') {
            if (!video.paused) {
                video.pause();
                hasActed = true;
            }
        }
    });
    return hasActed;
}