# Theme palettes

The credited colour palettes of Core's Theme tab and the licences that come with them.

- Kind: store · state: built · after: -
- `web/theme-presets.js`: `window.MERIDIAN_THEME_PRESETS`, 18 palettes (Catppuccin Mocha, Macchiato, Frappé, Latte; Dracula; Nord; Rosé Pine, Moon, Dawn; Everforest, Everforest Light; Kanagawa; Gruvbox; Tokyo Night, Storm; Solarized Dark, Light; One Dark). Each colour was read from the project's own file, each preset names its project, URL, licence and file.
- `conf/licenses/`: each licence as the project ships it, and `index.json` listing them, the icon sets in `front/theme/web/meridian-icons.js` (Lucide, Tabler, Phosphor) included. Gruvbox has no licence file; its README states MIT/X11 (the preset's credit says so).
- Made by `tools/gen/themepresets.py` from clones of the projects (it needs them on disk; the build needs no network). Carried over unchanged from the old Core.
- Meridian's own looks are `front/theme/web/meridian-looks.js`; the theme itself is applied by `front/theme/web/meridian-theme.js`.
