export interface BoundingBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface Transform {
    scale: number;
    removeAudio: boolean;
    reverse: boolean;
    speed: number;
}

export interface TimeRange {
    start: number;
    end: number;
}

export interface TranscodeParams {
    file: File;
    box: BoundingBox;
    transform: Transform;
    time: TimeRange;
}

export interface CommandIO {
    input: string;
    output: string;
}

export type BuildFFmpegCommandParams = {
    io: CommandIO;
    box: BoundingBox;
    transform: Transform;
    time: TimeRange;
};
