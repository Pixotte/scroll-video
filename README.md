# scroll-video

Après cette page, vous saurez pourquoi une vidéo parcourue au défilement saccade, surtout quand on remonte, et vous
pourrez réencoder la vôtre pour qu'elle suive la page dans les deux sens. Le module : une classe TypeScript d'environ
200 lignes (et sa version JavaScript), sans dépendance, qui pilote une balise `<video>` ordinaire, sans WebGL ni canvas.

**Démo : https://pixotte.github.io/scroll-video/** (faites défiler, puis remontez ; sur téléphone, le film passe en
portrait).

## Ce qu'il faut savoir

1. **Sauter d'image en image saccade.** Pour montrer une image précise (`currentTime`), le navigateur repart de l'image
   clé qui la précède et décode toutes les images jusqu'à elle. Avec les réglages par défaut de x264, une image clé
   arrive au plus toutes les 250 images : un film de 5 secondes n'en a souvent qu'une, au début. Chaque mouvement de
   molette peut alors coûter des dizaines d'images à décoder.
2. **En avant, jouer est fluide.** Une vidéo qui se joue est décodée dans l'ordre, une image après l'autre. Le module
   lance donc la lecture, de 0,75 à 4 fois la vitesse normale selon le retard du film sur la page, et l'arrête quand il
   l'a rattrapée. Dans la démo, en descendant à la molette, le film ne fait aucun saut : seulement des lectures.
3. **En arrière, une image clé toutes les 3 images rend le saut court.** Pour reculer, le module va droit à l'image
   voulue. Le film est encodé avec une image clé toutes les 3 images : un saut décode une à trois images. Mes mesures
   sur le film de la démo (1600 × 900, 156 images), 77 sauts en arrière, navigateurs sans accélération matérielle sur un
   PC Windows, les deux fichiers réencodés depuis le même film avec la même qualité (crf 27) :

   | | Image clé toutes les 3 images | Réglages par défaut de x264 |
   |---|---|---|
   | Firefox 155, durée médiane d'un saut | 10 à 11 ms | 124 à 128 ms |
   | Edge 159, durée médiane d'un saut | 8 ms | 43 ms |
   | Taille du fichier | 1,25 Mo | 0,70 Mo |

   À 60 images par seconde, l'écran laisse 16,7 ms par image.
4. **Le fichier entier en mémoire.** Le film est téléchargé une fois avec `fetch()`, puis lu depuis la mémoire
   (`URL.createObjectURL`). Un saut ne passe plus par le réseau et ne dépend pas d'un serveur qui doit répondre aux
   requêtes de morceaux de fichier (`Range`).
5. **L'image vraiment affichée.** `requestVideoFrameCallback` dit quelle image est à l'écran ; le module la recoupe
   avec l'horloge de la vidéo (`vue`). C'est sur elle qu'on cale un texte ou une étiquette.

**À faire aujourd'hui :** réencodez votre film avec cette commande, puis remontez la page avec l'ancien et le nouveau.

```sh
ffmpeg -i mon-film.mp4 -an \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset slow -crf 27 -profile:v high \
  -g 3 -keyint_min 1 -bf 0 -sc_threshold 0 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -movflags +faststart film.mp4
```

## La démo

`index.html`, sans étape de construction : la page, le module (`film_video.js`) et deux films dans `film/`, une montre
inventée rendue en 3D : `ouverture.mp4` (1600 × 900, 1,3 Mo) et `ouverture-p.mp4` (720 × 1280, 1,0 Mo, pour un écran
en portrait), chacun avec son image fixe `.webp`. Le compteur « image … / 156 » montre l'image vraiment affichée.

Pour l'ouvrir chez vous, servez le dossier (un double-clic ne suffit pas : le module et `fetch()` demandent une adresse
`http`) :

```sh
python -m http.server 8000
```

puis ouvrez http://localhost:8000/.

Si le visiteur demande moins d'animations (`prefers-reduced-motion`) ou si le navigateur ne lit pas le H.264, la page
garde l'image fixe du film et le dit.

## Utilisation

J'ai écrit ce module pour des sites où un objet rendu en 3D se démonte au défilement. Il ne lit pas le défilement
lui-même : la page lui donne un moment du film, de 0 à 1.

```html
<section class="histoire">
  <div class="scene"></div>
</section>
```

```css
.histoire { height: 400vh; }
.scene { position: sticky; top: 0; height: 100vh; overflow: hidden; }
.scene video { width: 100%; height: 100%; object-fit: cover; }
```

```js
import { FilmVideo } from './film_video.js';

const histoire = document.querySelector('.histoire');
const film = new FilmVideo(30);                    // 30 : images par seconde du fichier
document.querySelector('.scene').append(film.video);

const image = () => {
  const r = histoire.getBoundingClientRect();
  film.aller(Math.min(1, Math.max(0, -r.top / (r.height - innerHeight))));
  requestAnimationFrame(image);
};
film.charger('film.mp4').then((ok) => { if (ok) requestAnimationFrame(image); });
```

Appelez `aller()` à chaque image (`requestAnimationFrame`) tant que le film est à l'écran, pas seulement à l'événement
`scroll` : c'est à ces appels que le module arrête la lecture quand le film a rattrapé la page. En TypeScript, copiez
`film_video.ts` et importez `./film_video`.

`index.html` montre le reste : image fixe en attendant le film, film portrait sur téléphone (`oublier()` puis
`charger()` quand l'écran tourne), mouvement réduit.

## API

| | |
|---|---|
| `new FilmVideo(ips = 30)` | `ips` : images par seconde du fichier, celles de l'encodage. |
| `video` | La balise `<video>` à poser dans la page : muette, `playsinline`, `aria-hidden`, hors du parcours au clavier. |
| `charger(adresse)` | Télécharge le fichier une seule fois. Promesse : `true` quand le film est prêt, `false` s'il est introuvable ou illisible. |
| `aller(part)` | Le moment à montrer, de 0 à 1. À chaque image. |
| `derouler(vitesse, jusque = 1)` | Le visiteur s'est arrêté : le film se joue seul à cette vitesse jusqu'à `jusque`. À chaque image ; `aller()` reprend la main. |
| `placer(part)` | Va au moment exact sans jouer ; la promesse se tient quand l'image est là (tests, captures, film suivant posé sur sa première image). |
| `tourner()`, `repos()` | Une boucle sans fin ; l'arrêt. |
| `liberer()` | Rend le décodeur et garde le fichier en mémoire : `charger()` le remet aussitôt. |
| `oublier()` | Libère aussi le fichier, pour charger une autre adresse (le film portrait, par exemple). |
| `pret`, `duree`, `images` | Prêt ou non, durée en secondes, nombre d'images. |
| `moment` | Le moment montré, de 0 à 1, d'après l'horloge de la vidéo. |
| `vue` | Le numéro de l'image à l'écran (à partir de 0). |
| `estA(part)` | Vrai si le film est arrêté sur ce moment, à une demi-image près. |
| `surImage` | Fonction appelée quand l'image affichée change (avec `requestVideoFrameCallback`). |

Avec `derouler()`, le film prend de l'avance sur le défilement : gardez cette avance de côté et ajoutez-la au moment
donné à `aller()`, sinon le premier appel ramène le film en arrière.

## Encoder le film

La commande donnée plus haut part d'une vidéo. Depuis une suite d'images (un rendu 3D, par exemple), à 30 images par
seconde :

```sh
ffmpeg -framerate 30 -i rendu/%04d.png -an \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset slow -crf 27 -profile:v high \
  -g 3 -keyint_min 1 -bf 0 -sc_threshold 0 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -movflags +faststart film.mp4
```

- `-g 3 -keyint_min 1` : une image clé toutes les 3 images au plus.
- `-bf 0` : aucune image B ; une image ne dépend jamais d'une image qui la suit.
- `-sc_threshold 0` : pas d'image clé ajoutée aux changements de plan ; le rythme reste régulier.
- `-crf 27` : la qualité. Plus bas, plus net et plus lourd. Les films de la démo sont en 27.
- `-preset slow` : un fichier plus petit, un encodage plus long.
- `-profile:v high` et `format=yuv420p` : lisibles par les navigateurs et les téléphones.
- `scale=out_color_matrix=bt709:out_range=tv` et les quatre `-color_*` : les couleurs déclarées en BT.709. Dans la
  démo, le fond uni du film s'affiche à une unité près de la couleur CSS de la page (`#E5E3DD`, mesuré dans Firefox et
  Edge) : on ne voit pas où le film s'arrête.
- `-movflags +faststart` : l'index en tête du fichier.
- `-an` : pas de piste son ; la balise est muette.

Pour une boucle (`tourner()`), qui ne fait que se jouer : `-g` et `-keyint_min` égaux au nombre d'images de la boucle,
soit une seule image clé et un fichier plus léger.

L'image fixe, tirée de la première image du film :

```sh
ffmpeg -i film.mp4 -frames:v 1 -c:v libwebp -quality 82 film.webp
```

## Navigateurs et limites

- **Vérifié** : Firefox 155 et Edge 159 sous Windows, sans accélération matérielle, fenêtres de 1440 × 900 et
  390 × 844. Aucune erreur dans la console ; l'image affichée avance en descendant et revient en remontant, à la
  molette et au clavier (Page suivante, Espace, flèches, Fin, Début) ; film portrait sur la fenêtre étroite ; image
  fixe avec le mouvement réduit. **Pas vérifié** : Safari (macOS et iOS), Chrome sur Android, un vrai téléphone.
- **Poids** : tout le fichier arrive avant la première image (1,3 Mo pour la démo sur ordinateur). Gardez des films
  courts et montrez une image fixe en attendant. Une image clé toutes les 3 images alourdit le fichier : 1,8 fois
  pour le film de la démo.
- **Mémoire** : le fichier reste en mémoire jusqu'à `oublier()`. Pour plusieurs films sur une page, un `FilmVideo` par
  film, et `liberer()` pour ceux qui sont loin de l'écran.
- **Lecture automatique** : la vidéo est muette et `playsinline`, ce que les navigateurs demandent pour un `play()`
  sans geste du visiteur. Si `play()` est refusé quand même, le module saute à la place : le film suit la page, par
  à-coups.
- **iOS** : au chargement, le module joue la vidéo puis l'arrête aussitôt, parce que Safari sur iOS n'affiche pas
  l'image d'une vidéo déplacée à la main avant une première lecture. Je n'ai pas essayé cette démo sur un iPhone.
- **Sans `requestVideoFrameCallback`** : `vue` suit l'horloge de la vidéo.
- **Format** : la démo vérifie `canPlayType('video/mp4; codecs="avc1.640028"')` avant de lancer le film.
- **Mouvement réduit** : le module ne décide rien ; c'est à la page de ne pas le lancer (la démo garde une image fixe).
- **Adresse** : il faut une page servie en `http` ou `https` ; `fetch()` ne lit pas un fichier ouvert en `file://`.

## Licence

Le code est sous licence MIT, voir [LICENSE](LICENSE). Les films et images du dossier `film/` (une montre inventée,
rendue en 3D) n'en font pas partie : ils restent à Pixotte, tous droits réservés, et servent seulement à faire
tourner la démo. Pour votre site, encodez votre propre film avec la recette ci-dessus.

Écrit par Pixotte (https://pixotte.fr) : sites internet, 3D, applications, accessibilité, SEO et GEO.

---

## In English

After reading this page, you will know why a video scrubbed by page scroll stutters, especially when scrolling back
up, and you will be able to re-encode yours so that it follows the page both ways. The module: a TypeScript class of
about 200 lines (plus its JavaScript version), no dependencies, driving a plain `<video>` tag, with no WebGL and no
canvas.

**Demo: https://pixotte.github.io/scroll-video/** (scroll down, then back up; on a phone, the film switches to
portrait).

### What to know

1. **Seeking frame by frame stutters.** To show a given frame (`currentTime`), the browser goes back to the keyframe
   before it and decodes every frame up to it. With x264's default settings, a keyframe comes at most every 250
   frames: a 5-second film often has only one, at the start. Each wheel movement can then cost dozens of frames to
   decode.
2. **Going forward, playing is smooth.** A playing video is decoded in order, one frame after the other. So the module
   starts playback, at 0.75 to 4 times normal speed depending on how far the film lags behind the page, and pauses it
   once it has caught up. In the demo, scrolling down with the wheel, the film never seeks: it only plays.
3. **Going back, a keyframe every 3 frames keeps each seek short.** To go back, the module jumps straight to the wanted
   frame. The film is encoded with a keyframe every 3 frames: a seek decodes one to three frames. My measurements on
   the demo film (1600 × 900, 156 frames), 77 backward seeks, browsers without hardware acceleration on a Windows PC,
   both files re-encoded from the same film at the same quality (crf 27):

   | | Keyframe every 3 frames | x264 default settings |
   |---|---|---|
   | Firefox 155, median seek time | 10 to 11 ms | 124 to 128 ms |
   | Edge 159, median seek time | 8 ms | 43 ms |
   | File size | 1.25 MB | 0.70 MB |

   At 60 frames per second, the screen leaves 16.7 ms per frame.
4. **The whole file in memory.** The film is downloaded once with `fetch()`, then read from memory
   (`URL.createObjectURL`). A seek no longer goes through the network and does not depend on a server that must answer
   byte-range requests (`Range`).
5. **The frame really on screen.** `requestVideoFrameCallback` tells which frame is displayed; the module cross-checks
   it with the video clock (`vue`). That is the frame to align a text or a label with.

**One thing to do today:** re-encode your film with this command, then scroll back up the page with the old and the
new file.

```sh
ffmpeg -i my-film.mp4 -an \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset slow -crf 27 -profile:v high \
  -g 3 -keyint_min 1 -bf 0 -sc_threshold 0 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -movflags +faststart film.mp4
```

### The demo

`index.html`, with no build step: the page, the module (`film_video.js`) and two films in `film/`, an invented watch
rendered in 3D: `ouverture.mp4` (1600 × 900, 1.3 MB) and `ouverture-p.mp4` (720 × 1280, 1.0 MB, for a portrait
screen), each with its still `.webp` image. The "image … / 156" counter shows the frame really on screen. The page
text is in French.

To open it locally, serve the folder (double-clicking is not enough: the module and `fetch()` need an `http` address):

```sh
python -m http.server 8000
```

then open http://localhost:8000/.

If the visitor asks for less motion (`prefers-reduced-motion`) or if the browser cannot play H.264, the page keeps the
film's still image and says so.

### Usage

I wrote this module for websites where an object rendered in 3D comes apart as you scroll. It does not read the scroll
position itself: the page gives it a moment of the film, from 0 to 1. Identifiers are in French: `aller` (go to),
`charger` (load), `film.video`...

```html
<section class="histoire">
  <div class="scene"></div>
</section>
```

```css
.histoire { height: 400vh; }
.scene { position: sticky; top: 0; height: 100vh; overflow: hidden; }
.scene video { width: 100%; height: 100%; object-fit: cover; }
```

```js
import { FilmVideo } from './film_video.js';

const histoire = document.querySelector('.histoire');
const film = new FilmVideo(30);                    // 30: frames per second of the file
document.querySelector('.scene').append(film.video);

const image = () => {
  const r = histoire.getBoundingClientRect();
  film.aller(Math.min(1, Math.max(0, -r.top / (r.height - innerHeight))));
  requestAnimationFrame(image);
};
film.charger('film.mp4').then((ok) => { if (ok) requestAnimationFrame(image); });
```

Call `aller()` on every frame (`requestAnimationFrame`) while the film is on screen, not only on the `scroll` event:
these calls are where the module pauses playback once the film has caught up with the page. In TypeScript, copy
`film_video.ts` and import `./film_video`.

`index.html` shows the rest: a still image while the film loads, a portrait film on phones (`oublier()` then
`charger()` when the screen rotates), reduced motion.

### API

| | |
|---|---|
| `new FilmVideo(ips = 30)` | `ips`: frames per second of the file, as encoded. |
| `video` | The `<video>` tag to put in the page: muted, `playsinline`, `aria-hidden`, out of the keyboard tab order. |
| `charger(url)` | Load: downloads the file once. Promise: `true` when the film is ready, `false` if it is missing or unreadable. |
| `aller(part)` | Go to: the moment to show, from 0 to 1. On every frame. |
| `derouler(speed, upTo = 1)` | Run on: the visitor has stopped, the film plays by itself at this speed up to `upTo`. On every frame; `aller()` takes back control. |
| `placer(part)` | Place: goes to the exact moment without playing; the promise resolves when the frame is there (tests, screenshots, next film set on its first frame). |
| `tourner()`, `repos()` | An endless loop; stop. |
| `liberer()` | Release: frees the decoder and keeps the file in memory, so `charger()` brings it back at once. |
| `oublier()` | Forget: also frees the file, to load another URL (the portrait film, for example). |
| `pret`, `duree`, `images` | Ready or not, duration in seconds, number of frames. |
| `moment` | The moment shown, from 0 to 1, from the video clock. |
| `vue` | The number of the frame on screen (from 0). |
| `estA(part)` | True if the film is paused on that moment, within half a frame. |
| `surImage` | Function called when the displayed frame changes (with `requestVideoFrameCallback`). |

With `derouler()`, the film gets ahead of the scroll: keep that lead aside and add it to the moment you give to
`aller()`, otherwise the first call takes the film back.

### Encoding the film

The command above starts from a video. From an image sequence (a 3D render, for example), at 30 frames per second:

```sh
ffmpeg -framerate 30 -i render/%04d.png -an \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset slow -crf 27 -profile:v high \
  -g 3 -keyint_min 1 -bf 0 -sc_threshold 0 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -movflags +faststart film.mp4
```

- `-g 3 -keyint_min 1`: a keyframe at least every 3 frames.
- `-bf 0`: no B-frames; a frame never depends on a later one.
- `-sc_threshold 0`: no extra keyframe on scene cuts; the rhythm stays regular.
- `-crf 27`: quality. Lower is sharper and heavier. The demo films use 27.
- `-preset slow`: a smaller file, a longer encode.
- `-profile:v high` and `format=yuv420p`: playable by browsers and phones.
- `scale=out_color_matrix=bt709:out_range=tv` and the four `-color_*` options: colours tagged as BT.709. In the demo,
  the film's plain background is displayed within one unit of the page's CSS colour (`#E5E3DD`, measured in Firefox
  and Edge): you cannot see where the film ends.
- `-movflags +faststart`: the index at the start of the file.
- `-an`: no audio track; the tag is muted.

For a loop (`tourner()`), which only plays: set `-g` and `-keyint_min` to the number of frames of the loop, that is a
single keyframe and a lighter file.

The still image, taken from the first frame of the film:

```sh
ffmpeg -i film.mp4 -frames:v 1 -c:v libwebp -quality 82 film.webp
```

### Browsers and limits

- **Verified**: Firefox 155 and Edge 159 on Windows, without hardware acceleration, 1440 × 900 and 390 × 844 windows.
  No console error; the displayed frame moves forward when scrolling down and back when scrolling up, with the wheel
  and the keyboard (Page Down, Space, arrows, End, Home); portrait film in the narrow window; still image with reduced
  motion. **Not verified**: Safari (macOS and iOS), Chrome on Android, a real phone.
- **Weight**: the whole file arrives before the first frame (1.3 MB for the desktop demo). Keep films short and show a
  still image meanwhile. A keyframe every 3 frames makes the file heavier: 1.8 times for the demo film.
- **Memory**: the file stays in memory until `oublier()`. For several films on a page, one `FilmVideo` per film, and
  `liberer()` for those far from the screen.
- **Autoplay**: the video is muted and `playsinline`, which browsers require for a `play()` without a user gesture. If
  `play()` is refused anyway, the module seeks instead: the film follows the page, in jumps.
- **iOS**: on load, the module plays the video and pauses it at once, because Safari on iOS does not display the frame
  of a video moved by hand before a first playback. I have not tried this demo on an iPhone.
- **Without `requestVideoFrameCallback`**: `vue` follows the video clock.
- **Format**: the demo checks `canPlayType('video/mp4; codecs="avc1.640028"')` before starting the film.
- **Reduced motion**: the module decides nothing; it is up to the page not to start it (the demo keeps a still image).
- **Address**: the page must be served over `http` or `https`; `fetch()` cannot read a file opened as `file://`.

### Licence

The code is under the MIT licence, see [LICENSE](LICENSE). The films and images in the `film/` folder (an invented
watch, rendered in 3D) are not: they belong to Pixotte, all rights reserved, and are only there to run the demo. For
your site, encode your own film with the recipe above.

Written by Pixotte (https://pixotte.fr): websites, 3D, apps, accessibility, SEO and GEO.
