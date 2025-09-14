let player;
let queue = [];
let nowPlaying = null;
let isAdmin = false;
const ADMIN_PASSWORD = 'admin123';

const socket = io(); // Initialize Socket.IO client

// Determine if this client is the 'player' (computer in restaurant) or 'controller' (mobile)
const isPlayer = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

// --- 1. YouTube IFrame Player Setup ---
// The API will call this function when it's ready.
function onYouTubeIframeAPIReady() {
    player = new YT.Player('youtube-player', {
        height: '100%',
        width: '100%',
        playerVars: { 'autoplay': 0, 'controls': 1 },
        events: {
            'onReady': onPlayerReady,
            'onStateChange': onPlayerStateChange
        }
    });
}

function onPlayerReady(event) {
    console.log("Player is ready.");
    if (isPlayer) {
        socket.emit('playerReady'); // Inform server that player is ready
    }
}

function onPlayerStateChange(event) {
    if (isPlayer && event.data === YT.PlayerState.ENDED) {
        console.log("Video ended. Informing server.");
        socket.emit('videoEnded'); // Inform server that video has ended
    }
}

// --- 2. DOM Elements and Renderers ---
document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('searchInput');
    const searchButton = document.getElementById('searchButton');
    const adminLoginButton = document.getElementById('adminLoginButton');
    const resultsList = document.getElementById('resultsList');
    const queueList = document.getElementById('queueList');
    const playerOverlay = document.getElementById('player-overlay');
    const nowPlayingDisplay = document.createElement('div');
    nowPlayingDisplay.className = 'now-playing-info';
    document.querySelector('.player-wrapper').prepend(nowPlayingDisplay);

    const renderQueue = () => {
        queueList.innerHTML = '';
        if (queue.length === 0) {
            queueList.innerHTML = '<p style="text-align:center; padding: 1rem;">ຄິວວ່າງ</p>';
        }
        queue.forEach((video, index) => {
            queueList.appendChild(renderItem(video, 'queue', index));
        });
    };

    const renderNowPlaying = (video) => {
        if (video) {
            nowPlayingDisplay.innerHTML = `
                <p>ກຳລັງຫຼິ້ນ:</p>
                <p class="title">${video.title}</p>
                <p class="channel">${video.channel}</p>
            `;
        } else {
            nowPlayingDisplay.innerHTML = '<p>ບໍ່ມີເພງກຳລັງຫຼິ້ນ</p>';
        }
    };

    const renderItem = (video, type, index) => {
        const item = document.createElement('div');
        item.className = 'list-item';
        item.innerHTML = `
            <img src="${video.thumbnail}" alt="Thumbnail">
            <div class="info">
                <p class="title">${video.title}</p>
                <p class="channel">${video.channel}</p>
            </div>
        `;
        if (type === 'search') {
            const addButton = document.createElement('button');
            addButton.className = 'action-button';
            addButton.textContent = '+';
            addButton.title = 'ເພີ່ມເຂົ້າຄິວ';
            addButton.onclick = () => socket.emit('addToQueue', video); // Emit to server
            item.appendChild(addButton);
        } else if (type === 'queue' && isAdmin) {
            const deleteButton = document.createElement('button');
            deleteButton.className = 'action-button delete-button';
            deleteButton.textContent = '−';
            deleteButton.title = 'ລົບອອກຈາກຄິວ';
            deleteButton.onclick = () => socket.emit('removeFromQueue', index); // Emit to server
            item.appendChild(deleteButton);
        }
        return item;
    };

    // --- 3. Socket.IO Event Handlers (Client Side) ---
    socket.on('connect', () => {
        console.log('Connected to server via Socket.IO');
        socket.emit('registerClient', isPlayer ? 'player' : 'controller');
    });

    socket.on('initialState', (state) => {
        queue = state.queue;
        nowPlaying = state.nowPlaying;
        renderQueue();
        renderNowPlaying(nowPlaying);
    });

    socket.on('queueUpdate', (updatedQueue) => {
        queue = updatedQueue;
        renderQueue();
    });

    socket.on('nowPlayingUpdate', (updatedNowPlaying) => {
        nowPlaying = updatedNowPlaying;
        renderNowPlaying(nowPlaying);
    });

    socket.on('playVideo', (video) => {
        if (isPlayer && player) {
            console.log('Playing video on player:', video.title);
            player.loadVideoById(video.videoId);
            player.playVideo();
        } else if (!isPlayer) {
            console.log('Controller received playVideo command, but not playing.');
            // Controllers just update their UI, they don't play the video
        }
    });

    socket.on('playerDisconnected', () => {
        if (!isPlayer) {
            alert('เครื่องเล่นหลัก (คอมพิวเตอร์ในร้าน) ได้ตัดการเชื่อมต่อแล้ว. เพลงอาจจะหยุดเล่น.');
        }
    });

    // --- 4. Event Handlers (Search and Admin) ---
    const search = async () => {
        const query = searchInput.value;
        if (!query) return;
        try {
            const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
            const results = await response.json();
            resultsList.innerHTML = '';
            if (results.error) {
                throw new Error(results.details || results.error);
            }
            if (results.length === 0) {
                resultsList.innerHTML = '<p style="text-align:center; padding: 1rem;">ບໍ່ພົບຜົນການຄົ້ນຫາ</p>';
                return;
            }
            results.forEach(video => {
                resultsList.appendChild(renderItem(video, 'search'));
            });
        } catch (error) {
            alert(`Error searching: ${error.message}`);
        }
    };

    searchButton.addEventListener('click', search);
    searchInput.addEventListener('keypress', (e) => e.key === 'Enter' && search());

    adminLoginButton.addEventListener('click', () => {
        const password = prompt('ກະລຸນາໃສ່ລະຫັດຜ່ານຜູ້ດູແລ:');
        if (password === ADMIN_PASSWORD) {
            isAdmin = true;
            adminLoginButton.textContent = 'ເຂົ້າສູ່ລະບົບແລ້ວ';
            adminLoginButton.classList.add('admin-logged-in');
            if (isPlayer) {
                playerOverlay.style.display = 'none'; // Hide overlay for admin on player
            }
            alert('ເຂົ້າສູ່ລະບົບຜູ້ດູແລສຳເລັດ!');
            renderQueue(); // Re-render to show delete buttons
        } else if (password) {
            alert('ລະຫັດຜ່ານບໍ່ถูกต้อง!');
        }
    });

    // Hide player overlay for controllers
    if (!isPlayer) {
        playerOverlay.style.display = 'block';
        playerOverlay.innerHTML = '<p>กำลังควบคุมเครื่องเล่นหลัก...</p>';
        playerOverlay.style.backgroundColor = 'rgba(0,0,0,0.8)';
        playerOverlay.style.color = 'white';
        playerOverlay.style.fontSize = '1.5rem';
        playerOverlay.style.display = 'flex';
        playerOverlay.style.alignItems = 'center';
        playerOverlay.style.justifyContent = 'center';
    }
});