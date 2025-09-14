const express = require('express');
const http = require('http');
const { youtube_api_key } = require('./config.json');
const socketIo = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = socketIo(server); // Attach Socket.IO to the HTTP server
const PORT = process.env.PORT || 3000;

app.use(express.static('public'));

let musicQueue = [];
let nowPlaying = null;
let playerSocketId = null; // To keep track of the main player (computer in restaurant)

// API endpoint for searching YouTube
app.get('/api/search', async (req, res) => {
    const query = req.query.q;
    if (!query) {
        return res.status(400).json({ error: 'Query parameter "q" is required.' });
    }

    const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(query)}&type=video&maxResults=10&key=${youtube_api_key}`;

    try {
        const response = await fetch(url);
        const data = await response.json();

        if (data.error) {
            console.error('YouTube API Error:', data.error.message);
            return res.status(500).json({ error: 'Error fetching data from YouTube API.', details: data.error.message });
        }

        const results = data.items.map(item => ({
            videoId: item.id.videoId,
            title: item.snippet.title,
            channel: item.snippet.channelTitle,
            thumbnail: item.snippet.thumbnails.high.url
        }));

        res.json(results);

    } catch (error) {
        console.error('Failed to fetch from YouTube API:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Socket.IO connection handling
io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    // Client registers itself as a 'player' or 'controller'
    socket.on('registerClient', (type) => {
        if (type === 'player') {
            if (playerSocketId && playerSocketId !== socket.id) {
                // Disconnect previous player if a new one connects
                io.to(playerSocketId).emit('playerDisconnected');
                console.log('Previous player disconnected:', playerSocketId);
            }
            playerSocketId = socket.id;
            console.log('Player registered:', playerSocketId);
            // Send current state to the newly registered player
            socket.emit('initialState', { queue: musicQueue, nowPlaying: nowPlaying });
        } else if (type === 'controller') {
            console.log('Controller registered:', socket.id);
            // Send current state to the newly registered controller
            socket.emit('initialState', { queue: musicQueue, nowPlaying: nowPlaying });
        }
    });

    // --- Events from Controller ---
    socket.on('addToQueue', (video) => {
        musicQueue.push(video);
        io.emit('queueUpdate', musicQueue); // Update all clients
        if (!nowPlaying && playerSocketId) {
            // If nothing is playing, start playing the new song on the player
            nowPlaying = musicQueue.shift();
            io.to(playerSocketId).emit('playVideo', nowPlaying);
            io.emit('nowPlayingUpdate', nowPlaying);
            io.emit('queueUpdate', musicQueue); // Queue updated after shift
        }
    });

    socket.on('removeFromQueue', (index) => {
        if (index >= 0 && index < musicQueue.length) {
            musicQueue.splice(index, 1);
            io.emit('queueUpdate', musicQueue); // Update all clients
        }
    });

    // --- Events from Player ---
    socket.on('playerReady', () => {
        console.log('Player is ready to receive commands.');
        if (!nowPlaying && musicQueue.length > 0) {
            nowPlaying = musicQueue.shift();
            io.to(playerSocketId).emit('playVideo', nowPlaying);
            io.emit('nowPlayingUpdate', nowPlaying);
            io.emit('queueUpdate', musicQueue); // Queue updated after shift
        } else if (nowPlaying) {
            // If player reconnects and a song was playing, tell it to play that song
            io.to(playerSocketId).emit('playVideo', nowPlaying);
            io.emit('nowPlayingUpdate', nowPlaying);
        }
    });

    socket.on('videoEnded', () => {
        console.log('Video ended on player. Playing next in queue.');
        if (musicQueue.length > 0) {
            nowPlaying = musicQueue.shift();
            io.to(playerSocketId).emit('playVideo', nowPlaying);
            io.emit('nowPlayingUpdate', nowPlaying);
            io.emit('queueUpdate', musicQueue); // Queue updated after shift
        } else {
            nowPlaying = null;
            io.emit('nowPlayingUpdate', nowPlaying); // No song playing
        }
    });

    // --- Disconnect ---
    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
        if (socket.id === playerSocketId) {
            playerSocketId = null; // Clear player if it disconnects
            console.log('Player disconnected.');
            io.emit('playerDisconnected'); // Inform controllers
        }
    });
});

server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});