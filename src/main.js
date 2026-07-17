import Phaser from 'phaser';
import GameScene from './scenes/GameScene.js';

const config = {
    type: Phaser.AUTO,
    width: 650,
    height: 700,
    parent: 'game-canvas-container',
    transparent: true, // index.css background radial gradient shines through
    antialias: true,
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
    },
    scene: [GameScene]
};

const game = new Phaser.Game(config);
window.addEventListener('resize', () => game.scale.refresh());
