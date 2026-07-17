// Web Audio API Synthesizer (Simplified and Commented for Juniors)
// This file plays sound effects dynamically using math and sound waves.
// No audio files (mp3/wav) are loaded, which saves bandwidth and prevents load errors!

class SoundSynth {
    constructor() {
        this.ctx = null;    // AudioContext: The audio engine
        this.muted = false; // Mute switch
    }

    // Initialize the audio engine (browsers require this to start on a user click)
    init() {
        if (this.ctx) return;
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioContext();
    }

    // Resume audio if it was suspended (browser security block)
    resume() {
        this.init();
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    // Helper: Play a beep with a starting pitch, ending pitch, and duration
    playBeep(startFreq, endFreq, duration, type = 'sine') {
        if (this.muted) return;
        this.resume();
        if (!this.ctx) return;

        // 1. Create a sound wave generator (Oscillator)
        const oscillator = this.ctx.createOscillator();
        
        // 2. Create a volume control slider (Gain node)
        const gainNode = this.ctx.createGain();

        // 3. Connect them: Oscillator -> Volume Control -> Speakers
        oscillator.connect(gainNode);
        gainNode.connect(this.ctx.destination);

        // Configure the oscillator wave type
        oscillator.type = type;

        // Slide the pitch (frequency) from start to end
        oscillator.frequency.setValueAtTime(startFreq, this.ctx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(endFreq, this.ctx.currentTime + duration);

        // Slide the volume to fade out gradually (prevents clicking sounds)
        gainNode.gain.setValueAtTime(0.2, this.ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + duration);

        // Play the sound now and schedule it to stop
        oscillator.start();
        oscillator.stop(this.ctx.currentTime + duration + 0.02);
    }

    // Play sound when placing a stack (quick low click)
    playClick() {
        this.playBeep(140, 50, 0.1, 'sine');
    }

    // Play sound when merging tiles (higher ping, escalates with combo count)
    playMerge(comboCount = 0) {
        const pitchMultiplier = 1 + (comboCount * 0.15); // Increase pitch by 15% per combo
        const baseFreq = 440; // A4 note
        this.playBeep(baseFreq * pitchMultiplier, baseFreq * pitchMultiplier * 1.2, 0.15, 'sine');
    }

    // Play sound when clearing a stack of 5+ tiles (sparkling arpeggio chime)
    playClear() {
        if (this.muted) return;
        this.resume();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        const notes = [523, 659, 783, 1046]; // C5, E5, G5, C6 (C-Major chord progression)

        notes.forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, now + idx * 0.05); // staggered start
            
            gain.gain.setValueAtTime(0.15, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + idx * 0.05 + 0.2);
            
            osc.start(now + idx * 0.05);
            osc.stop(now + idx * 0.05 + 0.22);
        });
    }
}

export const synth = new SoundSynth();
export default synth;
