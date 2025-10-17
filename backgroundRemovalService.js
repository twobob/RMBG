const sharp = require('sharp');
const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');
const os = require('os');
const Jimp = require('jimp');

class BackgroundRemovalService {
    constructor() {
        this.segmenter = null;
        this.isInitialised = false;
        this.pipeline = null;
        this.RawImage = null;
        this.initPromise = null;
        this.loadingStatus = 'not_started';
        this.loadingMessage = 'Model initialization not started';
        this.errorDetails = null;
        this.startTime = null;
        this.debugInfo = null;
        this.lastProcessing = null;
    }

    async initialise() {
        if (this.initPromise) {
            return this.initPromise;
        }
        this.initPromise = this._doInitialise();
        return this.initPromise;
    }

    async _doInitialise(retryCount = 0) {
        if (this.isInitialised) return;
        
        const maxRetries = 2;
        this.loadingStatus = 'loading';
        this.loadingMessage = retryCount > 0 ? 
            `Retrying model initialization (attempt ${retryCount + 1}/${maxRetries + 1})...` :
            'Starting model initialization...';
        this.startTime = Date.now();
        this.errorDetails = null;
        
        console.log(`Loading Hugging Face Transformers and RMBG-1.4 model... (attempt ${retryCount + 1})`);
        
        try {
            this.loadingMessage = 'Importing Transformers.js library...';
            console.log('Step 1: Importing Transformers.js library...');
            
            const { pipeline, RawImage, env } = await import('@huggingface/transformers');
            this.pipeline = pipeline;
            this.RawImage = RawImage;
            
            if (retryCount > 0) {
                this.loadingMessage = 'Clearing corrupted cache and re-downloading model...';
                console.log('Step 2: Clearing cache due to previous failure...');
                env.allowLocalModels = false;
                env.allowRemoteModels = true;
            }
            
            this.loadingMessage = retryCount > 0 ? 
                'Re-downloading and loading RMBG-1.4 model...' :
                'Downloading and loading RMBG-1.4 model...';
            console.log(`Step ${retryCount > 0 ? '3' : '2'}: Downloading and loading RMBG-1.4 model...`);
            
            const modelPath = './models/RMBG-1.4';
            
            const configExists = fsSync.existsSync('./models/RMBG-1.4/config.json');
            const modelExists = fsSync.existsSync('./models/RMBG-1.4/onnx/model_quantized.onnx');
            
            console.log('=== FILE SYSTEM DEBUG ===');
            console.log('Current working directory:', process.cwd());
            console.log('Checking for ./models/RMBG-1.4/config.json:', configExists);
            console.log('Checking for ./models/RMBG-1.4/onnx/model_quantized.onnx:', modelExists);
            
            this.debugInfo = {
                cwd: process.cwd(),
                configExists: configExists,
                modelExists: modelExists,
                modelsDir: false,
                rmbgDir: false,
                onnxDir: false,
                rmbgFiles: [],
                onnxFiles: [],
                debugError: null,
                configContent: null,
                preprocessorContent: null
            };
            
            try {
                const modelsDir = fsSync.existsSync('./models');
                this.debugInfo.modelsDir = modelsDir;
                if (modelsDir) {
                    const rmbgDir = fsSync.existsSync('./models/RMBG-1.4');
                    this.debugInfo.rmbgDir = rmbgDir;
                    if (rmbgDir) {
                        this.debugInfo.rmbgFiles = fsSync.readdirSync('./models/RMBG-1.4');
                        const onnxDir = fsSync.existsSync('./models/RMBG-1.4/onnx');
                        this.debugInfo.onnxDir = onnxDir;
                        if (onnxDir) {
                            this.debugInfo.onnxFiles = fsSync.readdirSync('./models/RMBG-1.4/onnx');
                        }
                    }
                }
                if (configExists) {
                     this.debugInfo.configContent = JSON.parse(fsSync.readFileSync('./models/RMBG-1.4/config.json', 'utf8'));
                }
                if (fsSync.existsSync('./models/RMBG-1.4/preprocessor_config.json')) {
                    this.debugInfo.preprocessorContent = JSON.parse(fsSync.readFileSync('./models/RMBG-1.4/preprocessor_config.json', 'utf8'));
                }
            } catch (debugError) {
                this.debugInfo.debugError = debugError.message;
            }
            console.log('=== END DEBUG ===');
            
            if (configExists && modelExists) {
                this.loadingMessage = 'Loading local quantised RMBG-1.4 model...';
                console.log('Local model files found, loading from:', modelPath);
                
                env.allowRemoteModels = false;
                env.allowLocalModels = true;
                
                this.segmenter = await this.pipeline('image-segmentation', modelPath, {
                    local_files_only: true,
                    revision: 'main'
                });
                console.log('Successfully loaded local quantised model');
            } else {
                throw new Error('Local model files not found...');
            }
            
            const loadTime = ((Date.now() - this.startTime) / 1000).toFixed(2);
            this.isInitialised = true;
            this.loadingStatus = 'completed';
            this.loadingMessage = `Model loaded successfully in ${loadTime} seconds`;
            console.log(`RMBG-1.4 model loaded successfully in ${loadTime} seconds!`);

        } catch (error) {
            const loadTime = ((Date.now() - this.startTime) / 1000).toFixed(2);
            const isCorruptionError = error.message.includes('Protobuf') || error.message.includes('model.onnx');
            
            if (isCorruptionError && retryCount < maxRetries) {
                console.log(`Model cache corrupted, retrying... (${retryCount + 1}/${maxRetries})`);
                this.initPromise = null;
                await new Promise(resolve => setTimeout(resolve, 1000));
                return this._doInitialise(retryCount + 1);
            }
            
            this.loadingStatus = 'failed';
            this.loadingMessage = `Model loading failed after ${loadTime}s`;
            this.errorDetails = { message: error.message, stack: error.stack, timestamp: new Date().toISOString(), retryCount: retryCount };
            this.initPromise = null;
            console.error(`Error loading model after ${loadTime} seconds:`, error);
            throw error;
        }
    }

    applyAlphaMask(originalPixels, alphaMaskData) {
        const newPixelData = new Uint8ClampedArray(originalPixels);
        for (let i = 0; i < alphaMaskData.length; ++i) {
            const alphaMaskDataPoint = alphaMaskData[i];
            if (alphaMaskDataPoint) {
                newPixelData[i * 4 + 3] = alphaMaskDataPoint;
            }
        }
        return newPixelData;
    }

    async removeBackground(imageBuffer, options = {}) {
        await this.initialise();

        const startTime = Date.now();
        this.lastProcessing = { status: 'processing', startTime: startTime, imageSize: imageBuffer.length, stage: 'starting', error: null };

        // Set defaults for the new options
        const dilationAmount = options.dilation || 0;
        const blurAmount = options.blur === undefined ? 1 : options.blur;

        let tempFilePath = '';
        try {
            const metadata = await sharp(imageBuffer).metadata();

            tempFilePath = path.join(os.tmpdir(), `bg-removal-${Date.now()}.png`);
            await fs.writeFile(tempFilePath, imageBuffer);
            const sourceImage = await this.RawImage.read(tempFilePath);
            
            const result = await this.segmenter(sourceImage);
            if (!result || result.length === 0) throw new Error('No segmentation result');
            
            const [backgroundSegment] = result;
            if (!backgroundSegment || !backgroundSegment.mask) throw new Error('No mask in result');

            let maskData = backgroundSegment.mask.data;
            if (maskData instanceof Float32Array) {
                const scaled = new Uint8Array(maskData.length);
                for (let i = 0; i < maskData.length; i++) {
                    scaled[i] = Math.round(maskData[i] * 255);
                }
                maskData = scaled;
            }

            // DILATE and BLUR WITH SHARP
            let maskChain = sharp(Buffer.from(maskData), {
                raw: {
                    width: backgroundSegment.mask.width,
                    height: backgroundSegment.mask.height,
                    channels: 1
                }
            });

            if (dilationAmount > 0) {
                console.log(`Dilating mask by ${dilationAmount} pixels.`);
                maskChain = maskChain.dilate(dilationAmount);
            }

            if (blurAmount > 0) {
                console.log(`Blurring mask with sigma of ${blurAmount}.`);
                maskChain = maskChain.blur(blurAmount);
            }
            
            const finalMaskBuffer = await maskChain
                .resize(metadata.width, metadata.height)
                .png()
                .toBuffer();

            // MASK WITH JIMP
            const [image, maskImage] = await Promise.all([
                Jimp.read(imageBuffer),
                Jimp.read(finalMaskBuffer)
            ]);
            
            // maskImage.invert();
            
            image.mask(maskImage, 0, 0);

            const resultImage = await image.getBufferAsync(Jimp.MIME_PNG);
            
            const processingTime = ((Date.now() - startTime) / 1000).toFixed(2);
            this.lastProcessing = { status: 'completed', startTime, processingTime, imageSize: imageBuffer.length, outputSize: resultImage.length, stage: 'completed', error: null };
            console.log('Background removal completed successfully');
            return resultImage;

        } catch (error) {
            const processingTime = ((Date.now() - startTime) / 1000).toFixed(2);
            this.lastProcessing = { status: 'failed', startTime, processingTime, imageSize: imageBuffer.length, stage: this.lastProcessing?.stage || 'unknown', error: { message: error.message, stack: error.stack } };
            console.error('Error during background removal:', error);
            throw error;
        } finally {
            if (tempFilePath) {
                try {
                    await fs.unlink(tempFilePath);
                } catch (cleanupError) {
                    console.error(`Failed to clean up temporary file: ${tempFilePath}`, cleanupError);
                }
            }
        }
    }
}

module.exports = new BackgroundRemovalService();