/* Waits for the pictures, then opens the game. A picture that fails to load is simply left out. */
Art.load().catch(() => {}).then(() => { const s = document.createElement('script'); s.src = 'js/ui.js'; document.body.append(s); });
