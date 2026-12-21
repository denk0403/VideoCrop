import { MIN_SIZE, outputSize } from "./video-utils.mjs";

const clamp = (n, min, max) => Math.max(min, Math.min(Math.round(n), max));

export function initialBox(source) {
    return {
        x: 0,
        y: 0,
        width: Math.max(MIN_SIZE, Math.round(source.width / 3)),
        height: Math.max(MIN_SIZE, Math.round(source.height / 3)),
    };
}

export function sourceRatio({ width, height }) {
    let a = width,
        b = height;
    while (b) [a, b] = [b, a % b];
    return [width / a, height / a];
}

export function ratioError(ratio, source) {
    if (!(ratio > 0 && Number.isFinite(ratio))) return "Enter two positive numbers for the ratio.";
    if (ratio > source.width / MIN_SIZE || ratio < MIN_SIZE / source.height)
        return "This ratio can’t fit a crop of at least 50 × 50 pixels in this video.";
}

// Keep a floating-point ratio across gestures. Round only the final pixel dimensions.
function ratioSize(targetWidth, ratio, maxWidth, maxHeight) {
    const w = Math.max(
        MIN_SIZE,
        MIN_SIZE * ratio,
        Math.min(targetWidth, maxWidth, maxHeight * ratio),
    );
    // Derive the short side from the rounded long side to avoid compounding
    // subpixel errors on consecutive resizes.
    if (ratio >= 1) {
        const width = clamp(w, MIN_SIZE, maxWidth);
        return { width, height: clamp(width / ratio, MIN_SIZE, maxHeight) };
    }
    const height = clamp(w / ratio, MIN_SIZE, maxHeight);
    return { width: clamp(height * ratio, MIN_SIZE, maxWidth), height };
}

export function fitRatio(box, source, ratio) {
    // Preserve the crop's center and area where the source allows it.
    const { width, height } = ratioSize(
        Math.sqrt(box.width * box.height * ratio),
        ratio,
        source.width,
        source.height,
    );
    return {
        x: clamp(box.x + (box.width - width) / 2, 0, source.width - width),
        y: clamp(box.y + (box.height - height) / 2, 0, source.height - height),
        width,
        height,
    };
}

export function shrink(box, ratio) {
    if (ratio) {
        const target = ratio >= 1 ? box.width / 2 : (box.height * ratio) / 2;
        return { ...box, ...ratioSize(target, ratio, box.width, box.height) };
    }
    return {
        ...box,
        width: Math.max(MIN_SIZE, Math.round(box.width / 2)),
        height: Math.max(MIN_SIZE, Math.round(box.height / 2)),
    };
}

// Deltas always refer to the gesture's initial rectangle, in source pixels.
export function adjustBox(box, bounds, handle, dx, dy, ratio) {
    let { x, y, width, height } = box;
    if (handle === "move") {
        x = clamp(x + dx, 0, bounds.width - width);
        y = clamp(y + dy, 0, bounds.height - height);
    } else if (ratio) {
        const left = handle.includes("left"),
            right = handle.includes("right");
        const top = handle.includes("top"),
            bottom = handle.includes("bottom");
        const dw = left ? -dx : right ? dx : 0;
        const dh = top ? -dy : bottom ? dy : 0;
        if (!dw && !dh) return box;
        // Project corner drags onto the diagonal so a small change in pointer
        // direction cannot switch dimensions and make the selection jump.
        let target = left || right ? width + dw : (height + dh) * ratio;
        if ((left || right) && (top || bottom)) {
            const delta = (dw * ratio + dh) / (ratio * ratio + 1);
            target = ratio >= 1 ? width + delta * ratio : (height + delta) * ratio;
        }
        const size = ratioSize(
            target,
            ratio,
            left ? x + width : right ? bounds.width - x : bounds.width,
            top ? y + height : bottom ? bounds.height - y : bounds.height,
        );
        // Corners anchor the opposite corner. Edges center the other axis.
        return {
            x: clamp(
                x + (width - size.width) * (left ? 1 : right ? 0 : 0.5),
                0,
                bounds.width - size.width,
            ),
            y: clamp(
                y + (height - size.height) * (top ? 1 : bottom ? 0 : 0.5),
                0,
                bounds.height - size.height,
            ),
            ...size,
        };
    } else {
        if (handle.includes("left")) {
            x = clamp(x + dx, 0, box.x + width - MIN_SIZE);
            width += box.x - x;
        }
        if (handle.includes("right")) width = clamp(width + dx, MIN_SIZE, bounds.width - x);
        if (handle.includes("top")) {
            y = clamp(y + dy, 0, box.y + height - MIN_SIZE);
            height += box.y - y;
        }
        if (handle.includes("bottom")) height = clamp(height + dy, MIN_SIZE, bounds.height - y);
    }
    return { x, y, width, height };
}

export function validateBox({ x, y, width, height }, source) {
    if (![x, y, width, height].every(Number.isInteger))
        return "Use whole pixels for the crop area.";
    if (width < MIN_SIZE || height < MIN_SIZE) return "The crop must be at least 50 × 50 pixels.";
    if (x < 0 || y < 0 || x + width > source.width || y + height > source.height)
        return "Keep the crop inside the video. Reduce its size or move it closer to the top left.";
}

export function validate({ box, time, transform }, source) {
    const error = validateBox(box, source);
    if (error) return error;
    const { start, end } = time;
    if (!(start >= 0 && end > start && end <= source.duration))
        return "Start must be earlier than End, within the video duration.";
    if (
        ![start, end, transform.scale].every(
            (n) => Number.isFinite(n) && Number(n.toFixed(2)) === n,
        )
    )
        return "Use up to two decimal places for time and scale.";
    if (transform.scale < 0.1) return "Scale must be at least 0.1.";
    const { speed = 1 } = transform;
    if (!(speed >= 0.1 && speed <= 10)) return "Enter a speed between 0.1× and 10×.";
    const { width, height } = outputSize(box, transform.scale);
    if (width < MIN_SIZE || height < MIN_SIZE)
        return "Output must be at least 50 × 50 pixels. Increase the scale or crop size.";
    // Guard expensive upscales without rejecting full-size source videos.
    if (transform.scale > 1 && (Math.max(width, height) > 8192 || width * height > 8192 * 4096))
        return "Output is too large. Reduce the scale or crop size.";
}
