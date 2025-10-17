# RMBG Background Removal Service

A Node.js web service for removing backgrounds from images using the RMBG-1.4 AI model via Hugging Face Transformers.js.

## Overview

This is a test implementation of a background removal service. It processes one image at a time with no queue system or worker processes. The service loads the RMBG-1.4 quantized model locally and provides a simple web interface for uploading images and downloading results.

## Features

- Web-based image upload interface
- RMBG-1.4 model for background removal
- Local quantized model loading (44MB)
- PNG output with transparent backgrounds
- Real-time processing status on a restful interface
- File size limit: 10MB
- Supported formats: JPG, PNG, GIF (first frame only)

## Requirements

- Node.js 18.0.0 or higher
- 512MB+ RAM for model loading
- Local RMBG-1.4 model files

## Installation

```bash
npm install
```

## Model Setup

The service requires local RMBG-1.4 model files in the `models/RMBG-1.4/` directory:
- `config.json`
- `preprocessor_config.json` 
- `onnx/model_quantized.onnx` (copied as `model.onnx`)

## Usage

Start the server:
```bash
npm start
```

**Note for Windows users:** Some browsers and the Windows system curl may have connection issues to `http://localhost:3000/test` due to Windows networking/firewall configuration. However, the server works perfectly - you can access it via PowerShell or try different browsers:

```powershell
# Check status
Invoke-WebRequest -Uri "http://localhost:3000/test/status" -UseBasicParsing

# Test that web interface HTML exists
Invoke-WebRequest -Uri "http://localhost:3000/test/" -UseBasicParsing

# Note: Actual browser access may fail due to Windows networking issues
```

For deployment on servers, visit `http://localhost:3000/test` for the web interface (or your deployment server's URL).

## Live Demo

When deployed, the service endpoints would be:

- Web Interface: `https://<your-server.com>/test/`
- Status API: `https://<your-server.com>/test/status`
- Background removal: `https://<your-server.com>/test/remove-background`

where `<your-server.com>` is replaced by the domain of your actual server.

## API Endpoints

### POST /test/remove-background

Remove background from an uploaded image.

**Request:**
- Method: `POST`
- Content-Type: `multipart/form-data`
- Body: Form data with `image` field containing the image file
- Optional query parameters:
  - `dilation` (integer) - Mask dilation amount
  - `blur` (number) - Blur amount for edge smoothing

**Response:**
- Content-Type: `image/png`
- Body: PNG image with transparent background

**Example using curl:**
```bash
# Basic usage
curl -X POST --form "image=@your-image.jpg" http://localhost:3000/test/remove-background --output result.png

# With options
curl -X POST --form "image=@your-image.jpg" "http://localhost:3000/test/remove-background?dilation=2&blur=1.5" --output result.png

# On your deployed server
curl -X POST --form "image=@your-image.jpg" https://your-server.com/test/remove-background --output result.png

# On your deployed server with options
curl -X POST --form "image=@your-image.jpg" "https://your-server.com/test/remove-background?dilation=2&blur=1.5" --output result.png
```

### GET /test/status

Check service status and model loading state.

**Response:**
```json
{
    "status": "running",
    "modelLoaded": true,
    "loadingStatus": "completed",
    "loadingMessage": "Model loaded successfully in 0.44 seconds",
    "version": "NodeJS 20.18.1"
}
```

### GET /test/

Serves the web interface for testing the API.

## Dependencies

- `@huggingface/transformers` - AI model inference
- `express` - Web server
- `multer` - File upload handling
- `sharp` - Image processing
- `jimp` - Image manipulation
- `cors` - Cross-origin requests

## Limitations

- Single-threaded processing (one image at a time)
- No queue system or background workers
- No persistent storage
- Test implementation only
- Temporary files created during processing

## Architecture

The service uses:
- Express.js server with `/test` base path
- In-memory file upload via multer
- Temporary file creation for RawImage processing
- Sharp.js for image manipulation and alpha channel handling
- Local model loading to avoid remote download issues

It should run in cpu on a potato junk server tbh.  
Better than that would be great.