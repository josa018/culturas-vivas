import { PORTAL_COVER_DIMENSIONS } from "../shared/room-catalog";
import { ADMIN_MEDIA_LIMITS } from "./constants";
import { relocateMp4MoovToStart } from "./mp4-faststart";

export interface ScaledDimensions {
  readonly width: number;
  readonly height: number;
}

export interface OptimizedImageResult {
  readonly blob: Blob;
  readonly width: number;
  readonly height: number;
  readonly mimeType: typeof ADMIN_MEDIA_LIMITS.OUTPUT_IMAGE_MIME;
}

export interface PreparedMp4UploadResult {
  readonly file: File;
  readonly relocated: boolean;
}

export interface ExtractedVideoPosterResult {
  readonly posterBlob: Blob;
  readonly videoWidth: number;
  readonly videoHeight: number;
  readonly posterWidth: number;
  readonly posterHeight: number;
  readonly posterMimeType: typeof ADMIN_MEDIA_LIMITS.OUTPUT_IMAGE_MIME;
}

export interface ExtractVideoPosterOptions {
  readonly cropHalfSbsLeft?: boolean;
}

export interface ProcessorCanvas {
  width: number;
  height: number;
  drawImage(
    source: CanvasImageSource,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  drawImage(
    source: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  toBlob(mimeType: string, quality: number): Promise<Blob>;
}

export interface DecodedImageHandle {
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  readonly cleanup: () => void;
}

export interface DecodedVideoHandle {
  readonly source: CanvasImageSource;
  readonly videoWidth: number;
  readonly videoHeight: number;
  readonly cleanup: () => void;
}

export interface AdminMediaProcessorDeps {
  readonly createCanvas?: (width: number, height: number) => ProcessorCanvas;
  readonly decodeImage?: (file: Blob) => Promise<DecodedImageHandle>;
  readonly extractVideoFrame?: (
    file: Blob,
    seekSeconds?: number,
  ) => Promise<DecodedVideoHandle>;
}

const BYTES_PER_MIB = 1024 * 1024;
const HALF_SBS_EYE_DIVISOR = 2;

export interface CenterCropRect {
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
}

export function computeCenterCoverCropRect(
  srcWidth: number,
  srcHeight: number,
  targetWidth: number,
  targetHeight: number,
): CenterCropRect {
  if (srcWidth <= 0 || srcHeight <= 0 || targetWidth <= 0 || targetHeight <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(1, srcWidth), sh: Math.max(1, srcHeight) };
  }
  const srcRatio = srcWidth / srcHeight;
  const targetRatio = targetWidth / targetHeight;
  if (srcRatio > targetRatio) {
    const sw = Math.max(1, Math.round(srcHeight * targetRatio));
    const sx = Math.max(0, Math.floor((srcWidth - sw) / 2));
    return { sx, sy: 0, sw, sh: srcHeight };
  }
  const sh = Math.max(1, Math.round(srcWidth / targetRatio));
  const sy = Math.max(0, Math.floor((srcHeight - sh) / 2));
  return { sx: 0, sy, sw: srcWidth, sh };
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxEdge: number,
): ScaledDimensions {
  if (width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const longest = Math.max(width, height);
  if (longest <= maxEdge) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function defaultCreateCanvas(width: number, height: number): ProcessorCanvas {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable.");
  }
  return {
    get width() {
      return canvas.width;
    },
    set width(value: number) {
      canvas.width = value;
    },
    get height() {
      return canvas.height;
    },
    set height(value: number) {
      canvas.height = value;
    },
    drawImage: (
      source: CanvasImageSource,
      a: number,
      b: number,
      c: number,
      d: number,
      e?: number,
      f?: number,
      g?: number,
      h?: number,
    ) => {
      if (
        e !== undefined &&
        f !== undefined &&
        g !== undefined &&
        h !== undefined
      ) {
        ctx.drawImage(source, a, b, c, d, e, f, g, h);
      } else {
        ctx.drawImage(source, a, b, c, d);
      }
    },
    toBlob: (mimeType, quality) =>
      new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("Hubo un error al procesar la imagen seleccionada."));
              return;
            }
            resolve(blob);
          },
          mimeType,
          quality,
        );
      }),
  };
}

function defaultDecodeImage(file: Blob): Promise<DecodedImageHandle> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(
        new Error(
          "Hubo un error al abrir la imagen: es posible que el archivo esté dañado o no sea compatible.",
        ),
      );
    };
    img.src = objectUrl;
  });
}

function defaultExtractVideoFrame(
  file: Blob,
  seekSeconds?: number,
): Promise<DecodedVideoHandle> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    const fail = (message: string) => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(message));
    };

    video.onerror = () =>
      fail(
        "Hubo un error al leer el video: el archivo parece estar dañado o no es compatible.",
      );

    video.onloadedmetadata = () => {
      const requestedTime =
        typeof seekSeconds === "number" &&
        Number.isFinite(seekSeconds) &&
        seekSeconds >= 0
          ? seekSeconds
          : ADMIN_MEDIA_LIMITS.POSTER_SEEK_SECONDS;
      const targetTime =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.min(requestedTime, Math.max(0, video.duration - 0.05))
          : 0;
      video.currentTime = targetTime;
    };

    video.onseeked = () => {
      resolve({
        source: video,
        videoWidth: video.videoWidth || 1280,
        videoHeight: video.videoHeight || 720,
        cleanup: () => {
          video.removeAttribute("src");
          video.load();
          URL.revokeObjectURL(objectUrl);
        },
      });
    };

    video.src = objectUrl;
  });
}

/**
 * Optimizes client-selected images to WebP and captures MP4 video poster thumbnails cleanly.
 */
export class AdminMediaProcessor {
  private readonly createCanvas: (
    width: number,
    height: number,
  ) => ProcessorCanvas;
  private readonly decodeImage: (file: Blob) => Promise<DecodedImageHandle>;
  private readonly extractVideoFrame: (
    file: Blob,
    seekSeconds?: number,
  ) => Promise<DecodedVideoHandle>;

  constructor(deps: AdminMediaProcessorDeps = {}) {
    this.createCanvas = deps.createCanvas ?? defaultCreateCanvas;
    this.decodeImage = deps.decodeImage ?? defaultDecodeImage;
    this.extractVideoFrame = deps.extractVideoFrame ?? defaultExtractVideoFrame;
  }

  private async encodeImageToMaxEdge(
    file: Blob,
    maxEdge: number,
  ): Promise<OptimizedImageResult> {
    const handle = await this.decodeImage(file);
    try {
      const scaled = computeScaledDimensions(
        handle.width,
        handle.height,
        maxEdge,
      );
      const canvas = this.createCanvas(scaled.width, scaled.height);
      canvas.drawImage(handle.source, 0, 0, scaled.width, scaled.height);
      const blob = await canvas.toBlob(
        ADMIN_MEDIA_LIMITS.OUTPUT_IMAGE_MIME,
        ADMIN_MEDIA_LIMITS.IMAGE_WEBP_QUALITY,
      );
      return {
        blob,
        width: scaled.width,
        height: scaled.height,
        mimeType: ADMIN_MEDIA_LIMITS.OUTPUT_IMAGE_MIME,
      };
    } finally {
      handle.cleanup();
    }
  }

  public async optimizeImage(file: Blob): Promise<OptimizedImageResult> {
    return this.encodeImageToMaxEdge(
      file,
      ADMIN_MEDIA_LIMITS.MAX_IMAGE_EDGE_PX,
    );
  }

  public async optimizePortalCoverImage(
    file: Blob,
  ): Promise<OptimizedImageResult> {
    const handle = await this.decodeImage(file);
    try {
      const targetWidth = PORTAL_COVER_DIMENSIONS.WIDTH_PX;
      const targetHeight = PORTAL_COVER_DIMENSIONS.HEIGHT_PX;
      const crop = computeCenterCoverCropRect(
        handle.width,
        handle.height,
        targetWidth,
        targetHeight,
      );
      const canvas = this.createCanvas(targetWidth, targetHeight);
      canvas.drawImage(
        handle.source,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        0,
        0,
        targetWidth,
        targetHeight,
      );
      const blob = await canvas.toBlob(
        ADMIN_MEDIA_LIMITS.OUTPUT_IMAGE_MIME,
        ADMIN_MEDIA_LIMITS.IMAGE_WEBP_QUALITY,
      );
      return {
        blob,
        width: targetWidth,
        height: targetHeight,
        mimeType: ADMIN_MEDIA_LIMITS.OUTPUT_IMAGE_MIME,
      };
    } finally {
      handle.cleanup();
    }
  }

  public async optimizePosterImage(
    file: Blob,
  ): Promise<ExtractedVideoPosterResult> {
    const encoded = await this.encodeImageToMaxEdge(
      file,
      ADMIN_MEDIA_LIMITS.POSTER_MAX_WIDTH_PX,
    );
    return {
      posterBlob: encoded.blob,
      videoWidth: encoded.width,
      videoHeight: encoded.height,
      posterWidth: encoded.width,
      posterHeight: encoded.height,
      posterMimeType: encoded.mimeType,
    };
  }

  private validateMp4File(file: Blob): void {
    if (file.type && file.type !== "video/mp4") {
      throw new Error(
        "Hubo un error con el formato: el video debe ser un archivo MP4.",
      );
    }
    const maxMb = Math.round(
      ADMIN_MEDIA_LIMITS.MAX_VIDEO_BYTES / BYTES_PER_MIB,
    );
    if (file.size > ADMIN_MEDIA_LIMITS.MAX_VIDEO_BYTES) {
      throw new Error(
        `Hubo un error con el archivo: el video supera el peso máximo permitido (${maxMb} MB).`,
      );
    }
  }

  public async prepareMp4ForUpload(file: Blob): Promise<PreparedMp4UploadResult> {
    this.validateMp4File(file);

    const fileName =
      typeof File !== "undefined" && file instanceof File
        ? file.name
        : "video.mp4";
    const lastModified =
      typeof File !== "undefined" && file instanceof File
        ? file.lastModified
        : Date.now();

    const relocated = await relocateMp4MoovToStart(file);
    if (!relocated.relocated) {
      const preserved =
        typeof File !== "undefined" && file instanceof File
          ? file
          : new File([file], fileName, {
              type: file.type || "video/mp4",
              lastModified,
            });
      return { file: preserved, relocated: false };
    }

    const nextFile = new File([relocated.blob], fileName, {
      type: file.type || "video/mp4",
      lastModified,
    });
    return { file: nextFile, relocated: true };
  }

  public async extractVideoPoster(
    file: Blob,
    seekSeconds?: number,
    options: ExtractVideoPosterOptions = {},
  ): Promise<ExtractedVideoPosterResult> {
    this.validateMp4File(file);

    const handle = await this.extractVideoFrame(file, seekSeconds);
    try {
      const posterScaled = computeScaledDimensions(
        handle.videoWidth,
        handle.videoHeight,
        ADMIN_MEDIA_LIMITS.POSTER_MAX_WIDTH_PX,
      );
      const canvas = this.createCanvas(posterScaled.width, posterScaled.height);
      if (options.cropHalfSbsLeft) {
        const leftEyeWidth = Math.max(
          1,
          Math.floor(handle.videoWidth / HALF_SBS_EYE_DIVISOR),
        );
        canvas.drawImage(
          handle.source,
          0,
          0,
          leftEyeWidth,
          handle.videoHeight,
          0,
          0,
          posterScaled.width,
          posterScaled.height,
        );
      } else {
        canvas.drawImage(
          handle.source,
          0,
          0,
          posterScaled.width,
          posterScaled.height,
        );
      }
      const posterBlob = await canvas.toBlob(
        ADMIN_MEDIA_LIMITS.OUTPUT_IMAGE_MIME,
        ADMIN_MEDIA_LIMITS.IMAGE_WEBP_QUALITY,
      );
      return {
        posterBlob,
        videoWidth: handle.videoWidth,
        videoHeight: handle.videoHeight,
        posterWidth: posterScaled.width,
        posterHeight: posterScaled.height,
        posterMimeType: ADMIN_MEDIA_LIMITS.OUTPUT_IMAGE_MIME,
      };
    } finally {
      handle.cleanup();
    }
  }
}
