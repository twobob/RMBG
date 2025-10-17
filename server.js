const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const backgroundRemovalService = require('./backgroundRemovalService');

const app = express();
const port = process.env.PORT || 3000;

const basePath = '/test';

app.use(cors());
app.use(basePath, express.static('public'));
app.use(express.json());

const storage = multer.memoryStorage();
const upload = multer({
    storage: storage,
    limits: {
        fileSize: 10 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('Only image files are allowed!'), false);
        }
    }
});

backgroundRemovalService.initialise().catch(console.error);

app.get(basePath + '/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.post(basePath + '/remove-background', upload.single('image'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No image file provided' });
        }

        console.log(`Processing image: ${req.file.originalname}, size: ${req.file.size} bytes`);
        
        // Parse options from query parameters
        const options = {};
        if (req.query.dilation) {
            options.dilation = parseInt(req.query.dilation, 10);
            if (isNaN(options.dilation)) {
                return res.status(400).json({ error: 'Invalid dilation value. Must be an integer.' });
            }
        }
        if (req.query.blur) {
            options.blur = parseFloat(req.query.blur);
            if (isNaN(options.blur)) {
                return res.status(400).json({ error: 'Invalid blur value. Must be a number.' });
            }
        }

        const processedImage = await backgroundRemovalService.removeBackground(req.file.buffer, options);

        res.set({
            'Content-Type': 'image/png',
            'Content-Disposition': `attachment; filename="no-bg-${req.file.originalname.replace(/\.[^/.]+$/, '')}.png"`,
            'Content-Length': processedImage.length
        });
        res.send(processedImage);

    } catch (error) {
        console.error('Error processing image:', error);
        res.status(500).json({ 
            error: 'Failed to process image', 
            details: error.message 
        });
    }
});

app.get(basePath + '/status', (req, res) => {
    console.log('Status endpoint hit');
    
    const status = {
        status: 'running',
        modelLoaded: backgroundRemovalService.isInitialised,
        loadingStatus: backgroundRemovalService.loadingStatus,
        loadingMessage: backgroundRemovalService.loadingMessage,
        version: 'NodeJS ' + process.versions.node,
        timestamp: new Date().toISOString()
    };
    
    if (backgroundRemovalService.startTime) {
        status.loadingTimeSeconds = ((Date.now() - backgroundRemovalService.startTime) / 1000).toFixed(2);
    }
    
    if (backgroundRemovalService.debugInfo) {
        status.debugInfo = backgroundRemovalService.debugInfo;
    }
    
    if (backgroundRemovalService.lastProcessing) {
        status.lastProcessing = backgroundRemovalService.lastProcessing;
    }
    
    if (backgroundRemovalService.loadingStatus === 'failed' && backgroundRemovalService.errorDetails) {
        status.error = backgroundRemovalService.errorDetails;
    }
    
    res.json(status);
});

app.get(basePath + '/test', (req, res) => {
    console.log('Test endpoint hit');
    res.json({ message: 'Server is working' });
});

app.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ error: 'File too large. Maximum size is 10MB.' });
        }
    }
    res.status(500).json({ error: error.message });
});

app.listen(port, () => {
    console.log(`Background removal service running on port ${port}`);
    console.log(`Visit http://localhost:${port}${basePath} to use the service`);
});