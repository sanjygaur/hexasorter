import Phaser from 'phaser';
import { synth } from '../audio.js';
import { generateTextures, COLOR_KEYS, COLORS } from '../utils/texture.js';

export default class GameScene extends Phaser.Scene {
    constructor() {
        super({ key: 'GameScene' });
    }

    init() {
        // Game stats
        this.score = 0;
        this.highScore = parseInt(localStorage.getItem('hexasort_highscore') || '0');
        this.level = 1;
        this.levelTarget = 300; // Score needed to level up

        // Grid parameters
        this.gridRadius = 2; // Radius 2 = 19 board slots total
        this.tileSize = 42;  // Size of a single hexagon
        this.thickness = 8;  // Vertical overlap offset for 2.5D stack height rendering

        // Data lists
        this.boardSlots = new Map(); // Dictionary holding grid cells: "q,r" -> Slot
        this.deckSlots = [];        // Array of 3 spawner slots at the bottom
        
        // Cascade animation queue
        this.mergeQueue = [];
        this.isProcessing = false;  // Lock to disable input during merges
        this.comboCount = 0;        // Track merge chains in a single turn

        // Drag-and-drop state variables
        this.draggedStack = null;
        this.hoveredSlot = null;
        this.dragGroup = null;
        this.shadowGroup = null;

        // Current unlocked colors based on level
        this.activeColors = COLOR_KEYS.slice(0, 3); // Starts with Red, Blue, Green
    }

    create() {
        // 1. Generate slot and tile sprites dynamically
        generateTextures(this, this.tileSize);

        // 2. Initialize UI scoreboard text values
        this.updateUI();

        // 3. Generate layout geometry
        this.createBoardGrid();
        this.createDeckSlots();

        // 4. Fill deck slots with random colored stacks
        this.spawnDeck();

        // 5. Connect UI restart/mute buttons
        this.setupUIListeners();

        // 6. Connect mouse/touch interactive drag-and-drop listeners
        this.input.on('dragstart', this.onDragStart, this);
        this.input.on('drag', this.onDrag, this);
        this.input.on('dragend', this.onDragEnd, this);

        // 7. Connect HTML Overlay screen buttons
        document.getElementById('btn-start').onclick = () => {
            synth.resume();
            document.getElementById('welcome-overlay').classList.add('hidden');
        };

        document.getElementById('btn-play-again').onclick = () => {
            this.resetGame();
            document.getElementById('game-over-overlay').classList.add('hidden');
        };
    }

    // === 1. COORDINATE MATH & LAYOUT GENERATION ===

    // Maps a pointy-topped hexagonal grid
    createBoardGrid() {
        const cx = this.scale.width / 2;
        const cy = this.scale.height / 2 - 40;
        const W = this.tileSize * Math.sqrt(3); // Column spacing width
        const H = this.tileSize * 1.5;         // Row spacing height

        for (let q = -this.gridRadius; q <= this.gridRadius; q++) {
            // Find row boundaries for a centered hexagon shape
            const r1 = Math.max(-this.gridRadius, -q - this.gridRadius);
            const r2 = Math.min(this.gridRadius, -q + this.gridRadius);
            
            for (let r = r1; r <= r2; r++) {
                // Formula: Convert axial coordinate (q, r) to screen coordinate (x, y)
                const x = cx + W * (q + r / 2);
                const y = cy + H * r;

                // 2.5D Depth Ordering:
                // Stacks closer to the bottom (higher r) must render in front of stacks in the back.
                // We add 3 to make sure the value is always positive, and multiply by 100 to reserve layers.
                const baseDepth = (r + this.gridRadius + 1) * 100;

                const baseSprite = this.add.sprite(x, y, 'slot-base');
                baseSprite.setOrigin(0.5);
                baseSprite.setDepth(baseDepth);

                const slot = {
                    q, r, x, y,
                    baseSprite,
                    baseDepth,
                    stack: [],   // Color IDs in the stack (index 0 = bottom, last = top)
                    sprites: []  // Rendered tile sprites
                };
                this.boardSlots.set(`${q},${r}`, slot);
            }
        }
    }

    // Creates the 3 spawning deck slots at the bottom of the screen
    createDeckSlots() {
        const cx = this.scale.width / 2;
        const y = this.scale.height - 110;
        const spacing = 150;
        const xs = [cx - spacing, cx, cx + spacing]; // left, center, right positions

        for (let i = 0; i < 3; i++) {
            const x = xs[i];
            const baseSprite = this.add.sprite(x, y, 'deck-slot');
            baseSprite.setOrigin(0.5);
            baseSprite.setDepth(10);

            const slot = {
                index: i, x, y,
                stack: [], sprites: [], baseDepth: 20
            };

            // Zone: An invisible interactive area that detects mouse pointer drags
            const zone = this.add.zone(x, y, 90, 90);
            zone.setOrigin(0.5);
            zone.setInteractive({ draggable: true });
            zone.setData('slot', slot); // Save a link to this slot data inside the zone

            slot.zone = zone;
            this.deckSlots.push(slot);
        }
    }

    // Refills deck slots with random colored stacks
    spawnDeck() {
        this.deckSlots.forEach(slot => {
            const height = Phaser.Math.Between(3, 5); // Stack height (3 to 5 tiles)
            
            // Choose 1 or 2 random colors from currently unlocked list
            const numColors = Phaser.Math.Between(1, Math.min(2, this.activeColors.length));
            const selectedColors = Phaser.Utils.Array.Shuffle([...this.activeColors]).slice(0, numColors);
            
            const stack = [];
            while (stack.length < height) {
                const color = selectedColors[stack.length % selectedColors.length];
                const count = Math.min(Phaser.Math.Between(1, 2), height - stack.length);
                for (let k = 0; k < count; k++) stack.push(color);
            }

            slot.stack = stack;
            this.renderStack(slot);
        });
    }

    // Visually updates the stack sprites to match the slot.stack data array
    renderStack(slot) {
        // Destroy old sprites to prevent memory leaks
        slot.sprites.forEach(s => s.destroy());
        slot.sprites = [];
        
        if (slot.stack.length === 0) return;

        // Render from bottom (index 0) to top (last index)
        slot.stack.forEach((color, idx) => {
            const x = slot.x;
            const y = slot.y - idx * this.thickness; // Stack offset shifts tile upwards
            const s = this.add.sprite(x, y, `tile-${color}`);
            s.setOrigin(0.5);
            s.setDepth(slot.baseDepth + idx); // Layers are ordered bottom-to-top
            slot.sprites.push(s);
        });
    }

    // === 2. INTERACTION HANDLERS ===

    onDragStart(pointer, gameObject) {
        if (this.isProcessing) return; // Ignore drag if board is currently animating merges
        
        const slot = gameObject.getData('slot');
        if (!slot || slot.stack.length === 0) return;

        synth.resume(); // Ensure Audio Context runs
        this.draggedStack = slot;
        this.dragGroup = this.add.group();   // Holds tiles being dragged
        this.shadowGroup = this.add.group(); // Holds placement shadow preview tiles

        // Hide original stack static tiles
        slot.sprites.forEach(s => s.setVisible(false));

        // Create temporary dragging tiles that float and scale up slightly
        slot.stack.forEach((color, idx) => {
            const s = this.add.sprite(slot.x, slot.y - idx * this.thickness, `tile-${color}`);
            s.setOrigin(0.5);
            s.setScale(1.15); // Float/lift feedback scale
            s.setDepth(2000 + idx); // Draw on top of everything
            this.dragGroup.add(s);
        });
    }

    onDrag(pointer, gameObject, dragX, dragY) {
        if (!this.draggedStack) return;

        // Move all drag tiles with the mouse pointer
        const items = this.dragGroup.getChildren();
        items.forEach((sprite, idx) => {
            sprite.x = dragX;
            sprite.y = dragY - idx * this.thickness * 1.15;
        });

        // Snapping: Find if dragging stack is close enough to any empty grid cell
        let closest = null;
        let minDist = 50; // snapping radius distance (pixels)

        this.boardSlots.forEach(slot => {
            if (slot.stack.length > 0) return; // Must be empty
            const d = Phaser.Math.Distance.Between(dragX, dragY, slot.x, slot.y);
            if (d < minDist) {
                minDist = d;
                closest = slot;
            }
        });

        // Handle hover state updates
        if (closest !== this.hoveredSlot) {
            // Remove previous hover graphics
            if (this.hoveredSlot) {
                this.hoveredSlot.baseSprite.setTexture('slot-base');
                this.shadowGroup.clear(true, true);
            }
            this.hoveredSlot = closest;
            
            // Set new hover highlight outline and draw translucent ghost tiles
            if (this.hoveredSlot) {
                this.hoveredSlot.baseSprite.setTexture('slot-hover');
                
                this.draggedStack.stack.forEach((color, idx) => {
                    const sh = this.add.sprite(this.hoveredSlot.x, this.hoveredSlot.y - idx * this.thickness, `tile-${color}`);
                    sh.setOrigin(0.5);
                    sh.setAlpha(0.5); // Ghost preview alpha
                    sh.setDepth(this.hoveredSlot.baseDepth + idx);
                    this.shadowGroup.add(sh);
                });
            }
        }
    }

    onDragEnd(pointer, gameObject) {
        if (!this.draggedStack) return;
        const source = this.draggedStack;
        const target = this.hoveredSlot;

        // Clean up outline and shadow previews
        if (target) target.baseSprite.setTexture('slot-base');
        this.shadowGroup.clear(true, true);

        if (target && target.stack.length === 0) {
            // SUCCESS: Transfer stack data
            target.stack = [...source.stack];
            source.stack = [];
            source.sprites.forEach(s => s.destroy());
            source.sprites = [];

            this.renderStack(target);
            this.dragGroup.clear(true, true); // Clean up temp tiles

            synth.playClick();

            // Lock input controls and begin cascade merge check cycle
            this.isProcessing = true;
            this.mergeQueue.push(target);
            this.comboCount = 0;

            this.time.delayedCall(200, () => this.processMergeQueue());
        } else {
            // CANCELLED/MISSED: Slide tiles back to original deck slot
            const items = this.dragGroup.getChildren();
            let finishCount = 0;
            items.forEach((sprite, idx) => {
                this.tweens.add({
                    targets: sprite,
                    x: source.x,
                    y: source.y - idx * this.thickness,
                    scale: 1.0,
                    duration: 150,
                    ease: 'Quad.easeOut',
                    onComplete: () => {
                        finishCount++;
                        if (finishCount === items.length) {
                            // Restore static visibility
                            source.sprites.forEach(s => s.setVisible(true));
                            this.dragGroup.clear(true, true);
                        }
                    }
                });
            });
        }

        this.draggedStack = null;
        this.hoveredSlot = null;
    }

    // === 3. CASCADE SORT & CLEARING ENGINE ===

    // The core loop that evaluates matches recursively
    async processMergeQueue() {
        // If there are no more active merges to process, unlock inputs
        if (this.mergeQueue.length === 0) {
            this.isProcessing = false;
            document.getElementById('combo-banner').classList.add('hidden');

            // If deck slots are all empty, refill them for a new turn
            if (this.deckSlots.every(s => s.stack.length === 0)) {
                this.spawnDeck();
            }
            this.checkGameOver();
            return;
        }

        const active = this.mergeQueue.shift();
        if (!active || active.stack.length === 0) {
            this.processMergeQueue();
            return;
        }

        const topColor = active.stack[active.stack.length - 1];
        const neighbors = this.getNeighbors(active);
        
        // Find adjacent board slots that share the same top color
        const matchingNeighbors = neighbors.filter(n => {
            return n.stack.length > 0 && n.stack[n.stack.length - 1] === topColor;
        });

        if (matchingNeighbors.length > 0) {
            this.comboCount++;
            if (this.comboCount > 1) {
                const banner = document.getElementById('combo-banner');
                document.getElementById('combo-multiplier').textContent = `${this.comboCount}x`;
                banner.classList.remove('hidden');
            }
            synth.playMerge(this.comboCount - 1);

            // Stagger migrations from each matching neighbor
            // We use Promise.all to wait for all tiles to fly and land before checking next step
            const moves = matchingNeighbors.map(n => this.migrateTiles(n, active, topColor));
            await Promise.all(moves);

            // Add neighbor slots back to queue (since their top colors changed)
            matchingNeighbors.forEach(n => {
                if (!this.mergeQueue.includes(n)) this.mergeQueue.push(n);
            });

            // Re-add active slot to check again for subsequent matches
            if (!this.mergeQueue.includes(active)) this.mergeQueue.push(active);

            // Loop turn checking
            this.processMergeQueue();
        } else {
            // NO MERGES. Check if stack has reached clear height (5+ identical tiles at top)
            let matches = 0;
            for (let i = active.stack.length - 1; i >= 0; i--) {
                if (active.stack[i] === topColor) matches++;
                else break;
            }

            if (matches >= 5) {
                await this.clearTiles(active, matches);
                
                // Since clearing revealed a new color underneath, re-queue this slot to check for merges
                if (!this.mergeQueue.includes(active)) this.mergeQueue.push(active);
            }
            
            // Proceed to evaluate next item in queue
            this.processMergeQueue();
        }
    }

    // Return the 6 neighboring cells of a slot
    getNeighbors(slot) {
        // Pointy-topped hexagon relative axial offset list
        const offsets = [
            { q: 1, r: 0 },   // East
            { q: 1, r: -1 },  // North-East
            { q: 0, r: -1 },  // North-West
            { q: -1, r: 0 },  // West
            { q: -1, r: 1 },  // South-West
            { q: 0, r: 1 }    // South-East
        ];
        const result = [];
        offsets.forEach(o => {
            const key = `${slot.q + o.q},${slot.r + o.r}`;
            if (this.boardSlots.has(key)) {
                result.push(this.boardSlots.get(key));
            }
        });
        return result;
    }

    // Transfers matching top tiles from source stack to target stack
    migrateTiles(source, target, color) {
        return new Promise(resolve => {
            // Count matching tiles at top of source
            let count = 0;
            for (let i = source.stack.length - 1; i >= 0; i--) {
                if (source.stack[i] === color) count++;
                else break;
            }

            // Remove tiles from source data list
            const moving = source.stack.splice(source.stack.length - count, count);
            const targetBaseHeight = target.stack.length;

            this.renderStack(source); // Update source graphics immediately

            let finished = 0;
            moving.forEach((col, idx) => {
                const startX = source.x;
                const startY = source.y - (source.stack.length + idx) * this.thickness;
                const endX = target.x;
                const endY = target.y - (targetBaseHeight + idx) * this.thickness;

                // Create a temporary flying tile sprite
                const flier = this.add.sprite(startX, startY, `tile-${col}`);
                flier.setOrigin(0.5);
                flier.setDepth(2000 + idx);

                // --- Junior-Friendly Flying Animation ---
                // 1. Move linear position (x, y) to the destination
                this.tweens.add({
                    targets: flier,
                    x: endX,
                    y: endY,
                    duration: 320,
                    delay: idx * 40, // Staggers flights
                    ease: 'Cubic.easeOut',
                    onComplete: () => {
                        flier.destroy();
                        
                        // Push tile onto target stack data list and re-render
                        target.stack.push(col);
                        this.renderStack(target);
                        
                        finished++;
                        if (finished === count) resolve(); // Complete Promise once all tiles land
                    }
                });

                // 2. Parallel scale yoyo (scales up to 1.35 and back to 1.0)
                // This simulates a visual "hop" or 3D height arc!
                this.tweens.add({
                    targets: flier,
                    scale: 1.35,
                    duration: 160,
                    delay: idx * 40,
                    yoyo: true, // Auto reverses to starting scale
                    ease: 'Quad.easeOut'
                });
            });
        });
    }

    // Clears matching tiles from a stack
    clearTiles(slot, count) {
        return new Promise(resolve => {
            // Remove tiles from data
            slot.stack.splice(slot.stack.length - count, count);
            this.renderStack(slot); // Update graphics

            synth.playClear();

            // Spawn particles at clear height
            const primaryColor = COLORS[slot.sprites[0]?.texture.key.replace('tile-', '') || 'blue']?.top || 0x3b82f6;
            const particles = this.add.particles(slot.x, slot.y - (slot.stack.length * this.thickness), 'particle', {
                speed: { min: 80, max: 180 },
                angle: { min: 0, max: 360 },
                scale: { start: 1, end: 0 },
                blendMode: 'ADD',
                lifespan: 500,
                gravityY: 100,
                color: [primaryColor],
                maxParticles: 20
            });

            // Score math: points scale up with combos
            const points = count * 10 * (this.comboCount > 0 ? this.comboCount : 1);
            this.score += points;
            if (this.score > this.highScore) {
                this.highScore = this.score;
                localStorage.setItem('hexasort_highscore', this.highScore.toString());
            }

            this.updateUI();
            this.checkLevelProgress(points);

            this.time.delayedCall(350, () => {
                particles.destroy();
                resolve();
            });
        });
    }

    checkLevelProgress(points) {
        if (this.score >= this.levelTarget) {
            this.level++;
            this.levelTarget = this.levelTarget + 200 * this.level;
            
            // Add yellow and purple to unlocked colors list
            if (this.level === 2) this.activeColors = COLOR_KEYS.slice(0, 4);
            if (this.level >= 3) this.activeColors = COLOR_KEYS.slice(0, 5);

            // Draw floating level-up alert text on screen
            const txt = this.add.text(this.scale.width / 2, this.scale.height / 2 - 80, `LEVEL ${this.level}!`, {
                fontFamily: 'Outfit', fontSize: '36px', fill: '#ffffff', stroke: '#0f172a', strokeThickness: 5
            }).setOrigin(0.5).setDepth(4000);

            this.tweens.add({
                targets: txt,
                y: txt.y - 40,
                alpha: 0,
                duration: 1500,
                onComplete: () => txt.destroy()
            });
        }
        this.updateUI();
    }

    checkGameOver() {
        // Game Over when board slots are all occupied AND deck slots still have unplaceable tiles
        const boardFull = Array.from(this.boardSlots.values()).every(s => s.stack.length > 0);
        const deckHasTiles = this.deckSlots.some(s => s.stack.length > 0);

        if (boardFull && deckHasTiles) {
            document.getElementById('final-score').textContent = this.score.toString();
            document.getElementById('game-over-overlay').classList.remove('hidden');
        }
    }

    updateUI() {
        document.getElementById('score').textContent = this.score;
        document.getElementById('high-score').textContent = this.highScore;
        document.getElementById('level-display').textContent = `Level ${this.level}`;
        
        const percent = Math.min(100, Math.floor((this.score / this.levelTarget) * 100));
        document.getElementById('level-percent').textContent = `${percent}%`;
        document.getElementById('level-progress').style.width = `${percent}%`;
    }

    setupUIListeners() {
        document.getElementById('btn-restart').onclick = () => this.resetGame();
        
        const btnMute = document.getElementById('btn-mute');
        btnMute.onclick = () => {
            synth.muted = !synth.muted;
            if (synth.muted) {
                btnMute.innerHTML = '<i class="fa-solid fa-volume-xmark"></i> Unmute';
            } else {
                btnMute.innerHTML = '<i class="fa-solid fa-volume-high"></i> Mute';
            }
        };
    }

    resetGame() {
        this.score = 0;
        this.level = 1;
        this.levelTarget = 300;
        this.activeColors = COLOR_KEYS.slice(0, 3);

        this.boardSlots.forEach(slot => {
            slot.stack = [];
            this.renderStack(slot);
        });

        this.deckSlots.forEach(slot => {
            slot.stack = [];
            this.renderStack(slot);
        });

        this.mergeQueue = [];
        this.isProcessing = false;
        this.comboCount = 0;
        document.getElementById('combo-banner').classList.add('hidden');

        this.updateUI();
        this.spawnDeck();
    }
}
