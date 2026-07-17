// Simplified Graphics and Texture Generator (Explainable to Juniors)
// This file draws game graphics dynamically on start and stores them as sprites.
// This means we don't need to load external image files (.png/.jpg)!

export const COLORS = {
    red: { top: 0xef4444, side: 0xb91c1c },     // Bright red top, darker red side
    blue: { top: 0x3b82f6, side: 0x1d4ed8 },    // Bright blue top, darker blue side
    green: { top: 0x10b981, side: 0x047857 },   // ...
    yellow: { top: 0xf59e0b, side: 0xb45309 },
    purple: { top: 0x8b5cf6, side: 0x6d28d9 }
};

export const COLOR_KEYS = Object.keys(COLORS);

export function generateTextures(scene, tileSize) {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    const r = tileSize;              // Hexagon radius
    const w = r * Math.sqrt(3);      // Hexagon width formula
    const h = r * 2;                 // Hexagon height
    const pad = 10;                  // Canvas padding boundary

    // Math: Calculates the 6 vertices of a Pointy-Topped Hexagon
    const getHexPoints = (cx, cy, radius) => {
        const points = [];
        for (let i = 0; i < 6; i++) {
            // Angle increments by 60 degrees (PI/3 radians) starting at -90 degrees (-PI/2)
            const angle = (i * Math.PI) / 3 - Math.PI / 2;
            points.push({
                x: cx + radius * Math.cos(angle),
                y: cy + radius * Math.sin(angle)
            });
        }
        return points;
    };

    // 1. GENERATE GRID SLOT BASE TEXTURE
    g.clear();
    const slotPoints = getHexPoints((w + pad * 2) / 2, (h + pad * 2) / 2, r);
    g.fillStyle(0x1e293b, 1.0);  // Dark slate base fill
    g.fillPoints(slotPoints);
    g.lineStyle(2, 0x334155, 1.0); // Slate-700 outline
    g.strokePoints(slotPoints, true);
    g.generateTexture('slot-base', w + pad * 2, h + pad * 2);

    // 2. GENERATE HOVER HIGHLIGHT TEXTURE
    g.clear();
    g.fillStyle(0x1e293b, 1.0);
    g.fillPoints(slotPoints);
    g.lineStyle(3, 0x3b82f6, 1.0); // Bright Blue outline
    g.strokePoints(slotPoints, true);
    g.generateTexture('slot-hover', w + pad * 2, h + pad * 2);

    // 3. GENERATE DECK SLOT TEXTURE
    g.clear();
    g.fillStyle(0x0f172a, 0.6); // Semitransparent background
    g.fillPoints(slotPoints);
    g.lineStyle(1.5, 0x1e293b, 0.8);
    g.strokePoints(slotPoints, true);
    g.generateTexture('deck-slot', w + pad * 2, h + pad * 2);

    // 4. GENERATE 2.5D COLORED TILE TEXTURES
    const tH = 8; // 3D Extrusion Height (thickness)
    const tileW = w + pad * 2;
    const tileH = h + tH + pad * 2;
    const cx = tileW / 2;
    const cy = (tileH - tH) / 2 + pad;

    COLOR_KEYS.forEach(colorKey => {
        g.clear();
        const color = COLORS[colorKey];

        // 3D Illusion Simplification: 
        // Instead of complex triangle meshes, we draw TWO overlapping hexagons!
        // 1. Draw the "3D shadow/extrusion" face in a darker color shifted downwards by tH (8px)
        const bottomFace = getHexPoints(cx, cy + tH, r);
        g.fillStyle(color.side, 1.0);
        g.fillPoints(bottomFace);

        // 2. Draw the "Top face" in the bright main color at the normal height
        const topFace = getHexPoints(cx, cy, r);
        g.fillStyle(color.top, 1.0);
        g.fillPoints(topFace);

        // 3. Add a thin highlight line around the top face to make it look crisp and shiny!
        g.lineStyle(1, 0xffffff, 0.3);
        g.strokePoints(topFace, true);

        g.generateTexture(`tile-${colorKey}`, tileW, tileH);
    });

    // 5. GENERATE PARTICLE TEXTURE
    g.clear();
    g.fillStyle(0xffffff, 1.0);
    g.fillCircle(8, 8, 4); // small white circle for sparks
    g.generateTexture('particle', 16, 16);

    g.destroy();
}
