// Produit par TypeScript depuis film_video.ts (tsc film_video.ts --target es2022 --module esnext --lib es2022,dom).
// Pour modifier le module, modifier film_video.ts puis recompiler.

// scroll-video : un film parcouru au défilement de la page, dans une balise <video> ordinaire.
// Pas de WebGL ni de canvas : le navigateur affiche la vidéo lui-même, un téléphone la décode sans effort.
// Fait pour un film opaque, sur un fond uni de la couleur de la page.
//
// Conduite :
// - en avant, le film « court » derrière le défilement : il se joue, plus vite s'il est en retard. Une vidéo qui se
//   joue est fluide ; sauter d'image en image (currentTime à chaque mouvement) saccade ;
// - en arrière, ou pour un grand saut, il va droit au moment voulu. Le film est encodé avec une image clé toutes les
//   3 images : un saut ne décode qu'une à trois images, le retour ne saute pas ;
// - derouler() : le visiteur s'est arrêté, le film continue seul jusqu'à un arrêt ;
// - tourner() : une boucle sans fin.
// Le film est lu en entier en mémoire (blob) : un fichier en mémoire se parcourt partout, même chez un hébergeur qui
// ne sert pas les morceaux de fichier (requêtes Range). liberer() rend le décodeur sans oublier le fichier.
//
// Licence MIT, Pixotte (https://pixotte.fr).
export class FilmVideo {
    video;
    pret = false;
    duree = 1; // secondes
    images = 1; // nombre d'images du film
    image = 0; // l'image VRAIMENT affichée (requestVideoFrameCallback)
    surImage = null; // appelé quand l'image affichée change
    ips; // images par seconde du fichier
    fichier = ''; // adresse en mémoire (blob) du film déjà téléchargé
    attente = null;
    cible = 0;
    libre = 0; // vitesse du film qui se joue seul (0 : il suit le défilement)
    enBoucle = false;
    recule = false; // le dernier mouvement demandé allait en arrière
    rappelPose = false;
    // ips : les images par seconde du fichier vidéo (celles de l'encodage).
    constructor(ips = 30) {
        this.ips = ips;
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.preload = 'auto';
        v.disablePictureInPicture = true;
        v.setAttribute('disableremoteplayback', '');
        v.setAttribute('aria-hidden', 'true');
        v.tabIndex = -1;
        this.video = v;
    }
    // Charge le film (télécharge une seule fois ; après liberer(), le remet en place). Rend vrai s'il est prêt.
    charger(adresse) {
        if (this.pret)
            return Promise.resolve(true);
        if (!this.attente)
            this.attente = this.lire(adresse).finally(() => { this.attente = null; });
        return this.attente;
    }
    async lire(adresse) {
        const v = this.video;
        try {
            if (!this.fichier) {
                const reponse = await fetch(adresse);
                if (!reponse.ok)
                    throw new Error(`${adresse} : ${reponse.status}`);
                this.fichier = URL.createObjectURL(await reponse.blob());
            }
            const prete = new Promise((fin, rate) => {
                v.addEventListener('loadeddata', () => fin(), { once: true });
                v.addEventListener('error', () => rate(new Error(`${adresse} : illisible`)), { once: true });
            });
            v.src = this.fichier;
            v.load();
            await prete;
        }
        catch (e) {
            console.warn('Film indisponible.', e);
            return false;
        }
        this.duree = v.duration || 1;
        this.images = Math.max(1, Math.round(this.duree * this.ips));
        // Safari sur iOS n'affiche les images d'une vidéo déplacée à la main qu'après une première lecture.
        try {
            await v.play();
            v.pause();
        }
        catch { /* lecture refusée : le film se parcourt quand même ailleurs */ }
        if (!this.rappelPose && v.requestVideoFrameCallback) {
            this.rappelPose = true;
            const rappel = (_t, infos) => {
                const i = Math.min(this.images - 1, Math.max(0, Math.round(infos.mediaTime * this.ips)));
                if (i !== this.image) {
                    this.image = i;
                    this.surImage?.(i);
                }
                v.requestVideoFrameCallback?.(rappel);
            };
            v.requestVideoFrameCallback(rappel);
        }
        this.pret = true;
        return true;
    }
    // Rend le décodeur (film loin de l'écran) ; le fichier reste en mémoire, charger() le remet en un instant.
    liberer() {
        if (!this.pret)
            return;
        this.pret = false;
        this.enBoucle = false;
        this.video.pause();
        this.video.removeAttribute('src');
        this.video.load();
    }
    // Oublie aussi le fichier téléchargé : le prochain charger() peut prendre une autre adresse (le téléphone a tourné,
    // on passe au film de l'autre format).
    oublier() {
        this.liberer();
        if (this.fichier)
            URL.revokeObjectURL(this.fichier);
        this.fichier = '';
    }
    // L'instant (secondes) du milieu de l'image qui correspond à la part (0 à 1) du film.
    instant(part) {
        const i = Math.min(1, Math.max(0, part)) * (this.images - 1);
        return (i + 0.5) / this.ips;
    }
    // Le moment du film à montrer, de 0 à 1 (à appeler à chaque image tant que le film est à l'écran).
    aller(part) {
        this.libre = 0;
        const c = this.instant(part);
        if (c < this.cible - 1e-4)
            this.recule = true;
        else if (c > this.cible + 1e-4)
            this.recule = false;
        this.cible = c;
        this.demander();
    }
    // Le visiteur s'est arrêté : le film se joue seul, à cette vitesse, jusqu'à la part donnée (à appeler à chaque
    // image tant qu'il est arrêté ; aller() reprend la main).
    derouler(vitesse, jusque = 1) {
        this.libre = vitesse;
        this.cible = this.instant(jusque);
        this.demander();
    }
    // Va au moment exact, sans courir (tests automatiques, captures, film voisin posé d'avance sur sa première image).
    // La promesse se tient quand l'image est là.
    placer(part) {
        const v = this.video;
        this.libre = 0;
        this.cible = this.instant(part);
        if (!this.pret)
            return Promise.resolve();
        if (!v.paused)
            v.pause();
        if (Math.abs(v.currentTime - this.cible) < 0.001 && !v.seeking)
            return Promise.resolve();
        return new Promise((fin) => {
            const fini = () => { clearTimeout(garde); fin(); };
            const garde = setTimeout(fini, 1500);
            v.addEventListener('seeked', fini, { once: true });
            v.currentTime = this.cible;
        });
    }
    // Une boucle : se joue sans fin, à vitesse réelle, depuis son début. repos() l'arrête.
    tourner() {
        const v = this.video;
        if (!this.pret || this.enBoucle)
            return;
        this.libre = 0;
        this.enBoucle = true;
        v.loop = true;
        v.playbackRate = 1;
        v.currentTime = 0;
        void v.play().catch(() => undefined);
    }
    // Le film n'est plus à l'écran, ou sa boucle s'efface : il s'arrête.
    repos() {
        this.enBoucle = false;
        if (!this.video.paused)
            this.video.pause();
    }
    // Le moment montré, de 0 à 1 (d'après l'horloge de la vidéo).
    get moment() {
        const i = this.video.currentTime * this.ips - 0.5;
        return Math.min(1, Math.max(0, i / Math.max(1, this.images - 1)));
    }
    // Le numéro de l'image à l'écran : en lecture, celle que le navigateur vient de présenter, tant qu'elle reste à deux
    // images de l'horloge de la vidéo ; sinon celle de l'horloge. Le rappel du navigateur ne suffit pas seul : à l'arrêt
    // il ne vient pas toujours, à la reprise le dernier reçu date d'avant l'arrêt, et il a été vu annoncer en lecture
    // une image très en avance (jusqu'à 9 images dans un Firefox de test).
    get vue() {
        const v = this.video;
        const horloge = Math.min(this.images - 1, Math.max(0, Math.round(v.currentTime * this.ips - 0.5)));
        if (!v.paused && this.rappelPose && Math.abs(this.image - horloge) <= 2)
            return this.image;
        this.image = horloge;
        return horloge;
    }
    // Vrai quand le film est arrêté sur la part donnée (à une demi-image près).
    estA(part) {
        const v = this.video;
        return this.pret && v.paused && !v.seeking && Math.abs(v.currentTime - this.instant(part)) < 0.6 / this.ips;
    }
    demander() {
        const v = this.video;
        if (!this.pret || v.seeking || this.enBoucle)
            return;
        const ecart = this.cible - v.currentTime;
        if (this.libre > 0) {
            // Le film se joue seul, sans à-coups, et s'arrête à sa cible.
            if (ecart > 0.6 / this.ips) {
                v.playbackRate = this.libre;
                if (v.paused)
                    void v.play().catch(() => undefined);
            }
            else if (!v.paused) {
                v.pause();
                v.currentTime = this.cible; // exactement sur l'image de l'arrêt (une boucle peut y commencer)
            }
            return;
        }
        if (ecart > 0.6 / this.ips && ecart < 2) {
            // En retard : le film se joue, d'autant plus vite que l'écart est grand.
            v.playbackRate = Math.min(4, Math.max(0.75, ecart * 2.6));
            if (v.paused)
                void v.play().catch(() => { v.currentTime = this.cible; });
            return;
        }
        if (!v.paused) {
            v.pause();
            if (ecart >= 0 && ecart <= 0.6 / this.ips)
                return; // arrivé en se jouant : l'image est la bonne
        }
        // En avançant, le film a joué un peu plus loin que demandé (machine occupée) : il attend là que le défilement le
        // rattrape, il ne revient pas en arrière (sinon l'image fait 64, 60, 64 : un à-coup visible).
        if (ecart < 0 && ecart > -0.4 && !this.recule)
            return;
        // En arrière, ou grand saut : droit au moment voulu.
        if (ecart < -0.4 / this.ips || ecart >= 2)
            v.currentTime = this.cible;
    }
}
