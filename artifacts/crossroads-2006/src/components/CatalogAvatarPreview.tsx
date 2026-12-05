import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { PlayerAppearance } from '@workspace/api-client-react';
import type { CatalogItem, CatalogSlot } from '@workspace/catalog/items';
import type { CatalogAppearance } from '@/game/multiplayer';

type PreviewLook = {
  equipped?: Partial<Record<CatalogSlot, string | string[] | null>>;
  accessoryColors?: Record<string, string>;
  ownedItems?: string[];
} | null;

type Props = {
  look?: PreviewLook;
  itemPreview?: CatalogItem | null;
  appearance?: PlayerAppearance;
  className?: string;
};

function avatarEquippedFromPreview(
  equipped: Partial<Record<CatalogSlot, string | string[] | null>>,
): CatalogAppearance['equipped'] {
  return {
    head: typeof equipped.head === 'string' ? equipped.head : null,
    face: typeof equipped.face === 'string' ? equipped.face : null,
    shirt: typeof equipped.shirt === 'string' ? equipped.shirt : null,
    tshirt: typeof equipped.tshirt === 'string' ? equipped.tshirt : null,
    pants: typeof equipped.pants === 'string' ? equipped.pants : null,
    death: typeof equipped.death === 'string' ? equipped.death : null,
    icon: typeof equipped.icon === 'string' ? equipped.icon : null,
    pack: typeof equipped.pack === 'string' ? equipped.pack : null,
    hat: equipped.hat,
    hair: equipped.hair,
    front: equipped.front,
    back: equipped.back,
    waist: equipped.waist,
    shoulder: equipped.shoulder,
    emote: equipped.emote,
  };
}

const CLOTHING_COLORS: Record<string, string> = {
  'shirt-miku': '#aab3bc', 'shirt-basic-black': '#202126', 'shirt-basic-white': '#f1f1ed', 'shirt-guest': '#08090c',
  'shirt-tuxedo': '#252733', 'shirt-fan': '#673b96', 'shirt-flannel': '#4a2569', 'shirt-lunar-rabbit': '#252c43',
  'shirt-sponge': '#f7f5ed', 'shirt-rich': '#f0c82e', 'shirt-aero': '#eceef0', 'shirt-shedletsky': '#f7f7f4',
  'shirt-ruru': '#d79bcf', 'shirt-vest': '#70459c', 'shirt-shrine-maiden': '#bd2d43', 'shirt-bsod': '#1165c8', 'shirt-jumperwho': '#ec86b7',
  'pants-miku': '#171d29', 'pants-jeans': '#315da1', 'pants-black-jeans': '#20242a', 'pants-guest': '#08090c',
  'pants-tuxedo': '#252733', 'pants-sponge': '#9a642d', 'pants-fan': '#673b96', 'pants-socks-shorts': '#1a1a20',
  'pants-lunar-rabbit': '#d3c4a6', 'pants-rich': '#d7b72b', 'pants-aero': '#e5e7e9', 'pants-shedletsky-short': '#8cccf7',
  'pants-ruru': '#b78acb', 'pants-shrine-maiden': '#bf3045', 'pants-shedletsky-shorts': '#8cccf7', 'pants-bsod': '#1165c8', 'pants-jumperwho': '#f0e9dd',
};

const HAT_COLORS: Record<string, string> = {
  'hat-tophat': '#292929', 'hat-fedora': '#6a422b', 'hat-crown': '#e3bd39', 'hat-cone': '#ff6a13', 'hat-pot': '#787e80',
  'hat-bunny-ears': '#ffffff', 'hat-shrine-bow': '#d73544', 'hat-rich': '#f2cf2b', 'hat-floppy-bow': '#514637',
  'hat-censor': '#08090a', 'hat-clockwork-shades': '#1d252e', 'hat-deer-horns': '#8a5d3a', 'hat-pink-princess': '#ee9dc9',
  'hat-jumperwho-glasses': '#292c34', 'hat-jumperwho-cat-ears': '#ed83b6',
};
const HAIR_COLORS: Record<string, string> = {
  'hair-miku': '#28b9c6', 'hair-lunar-rabbit': '#b8a1db', 'hair-shrine-maiden': '#29232b', 'hair-buzz': '#4b392d',
  'hair-scene': '#30262f', 'hair-ruru': '#c78fc6', 'hair-fan': '#673b96', 'hair-baldi': '#d9c83e', 'hair-jumperwho': '#6b493c',
};

export function CatalogAvatarPreview({ look, itemPreview, appearance, className = '' }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let frame = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let observer: ResizeObserver | null = null;
    let scene: THREE.Scene | null = null;
    let avatar: THREE.Group | null = null;
    let applyPreviewEmote: ((target: THREE.Group, id: string, time: number) => void) | null = null;

    const disposeSceneResources = () => {
      if (!scene) return;
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>();
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.Sprite)) return;
        if (object.geometry) geometries.add(object.geometry);
        const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of objectMaterials) {
          if (!material) continue;
          materials.add(material);
          const map = (material as THREE.MeshStandardMaterial).map;
          if (map && map.userData.larpbloxSharedAssetTexture !== true) textures.add(map);
          const spriteMap = (material as THREE.SpriteMaterial).map;
          if (spriteMap && spriteMap.userData.larpbloxSharedAssetTexture !== true) textures.add(spriteMap);
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
      scene.clear();
      avatar = null;
      scene = null;
    };

    const showFallback = (error: unknown) => {
      console.error('[Larpblox] Avatar preview failed; keeping Character usable.', error);
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      observer = null;
      disposeSceneResources();
      try { renderer?.dispose(); } catch { /* Ignore WebGL context cleanup failures. */ }
      renderer = null;
      if (!disposed && host.isConnected) {
        host.replaceChildren();
        host.textContent = '3D preview is unavailable in this browser. You can still buy and equip items.';
      }
    };

    const initialize = async () => {
      try {
        // Lazy-load the full game module inside a guarded effect. The Character page itself
        // must still work if the game renderer or WebGL context fails to initialize.
        const game = await import('@/game/CrossroadsGame');
        if (disposed || !host.isConnected) return;
        applyPreviewEmote = game.applyEmotePose;

        scene = new THREE.Scene();
        const activeScene = scene;
        const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 100);
        camera.position.set(6.3, 4.0, 11.0);
        camera.lookAt(0, 2.95, 0);
        activeScene.add(new THREE.HemisphereLight('#eaf4ff', '#6b6e78', 2.1));
        const keyLight = new THREE.DirectionalLight('#ffffff', 2.4);
        keyLight.position.set(4, 8, 6);
        activeScene.add(keyLight);
        const fillLight = new THREE.DirectionalLight('#b7d5ff', 1.1);
        fillLight.position.set(-5, 3, -3);
        activeScene.add(fillLight);
        const shadow = new THREE.Mesh(
          new THREE.CircleGeometry(1.45, 36),
          new THREE.MeshBasicMaterial({ color: '#293748', transparent: true, opacity: 0.16 }),
        );
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.02;
        activeScene.add(shadow);

        const equipped = { ...(look?.equipped ?? {}) } as Partial<Record<CatalogSlot, string | string[] | null>>;
        if (itemPreview) {
          if (itemPreview.slot === 'hat' || itemPreview.slot === 'hair' || itemPreview.slot === 'emote' || itemPreview.slot === 'front' || itemPreview.slot === 'back' || itemPreview.slot === 'waist' || itemPreview.slot === 'shoulder') {
            const existing = equipped[itemPreview.slot];
            const stack = Array.isArray(existing) ? existing.filter((id): id is string => typeof id === 'string') : typeof existing === 'string' ? [existing] : [];
            const withoutItem = stack.filter((id) => id !== itemPreview.id);
            const max = itemPreview.slot === 'emote' ? 8 : 3;
            equipped[itemPreview.slot] = [...withoutItem, itemPreview.id].slice(-max);
          } else equipped[itemPreview.slot] = itemPreview.id;
        }
        const avatarLook: CatalogAppearance = {
          equipped: avatarEquippedFromPreview(equipped),
          accessoryColors: look?.accessoryColors ?? {},
          ownedItems: look?.ownedItems ?? [],
        };
        avatar = game.makeAvatar(appearance, avatarLook);
        activeScene.add(avatar);

        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
        const isCompactPreview = className.includes('emote-wheel');
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCompactPreview ? 0.85 : 1.15));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.shadowMap.enabled = false; // Small try-on canvases don't need expensive per-preview shadow maps.
        renderer.setClearColor(0x000000, 0);
        host.replaceChildren(renderer.domElement);

        const resize = () => {
          if (!renderer || disposed) return;
          const width = Math.max(1, host.clientWidth);
          const height = Math.max(1, host.clientHeight);
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
        };
        observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
        observer?.observe(host);
        resize();

        let lastDrawAt = 0;
        const draw = (time: number) => {
          if (disposed || !renderer || !avatar || !scene) return;
          const minimumFrameMs = className.includes('emote-wheel') ? 100 : 40;
          if (time - lastDrawAt < minimumFrameMs) { frame = window.requestAnimationFrame(draw); return; }
          lastDrawAt = time;
          try {
            avatar.rotation.y += 0.0035;
            if (itemPreview?.slot === 'emote') {
              applyPreviewEmote?.(avatar, itemPreview.id, performance.now() / 1000);
            }
            renderer.render(scene, camera);
          } catch (error) {
            showFallback(error);
            return;
          }
          frame = window.requestAnimationFrame(draw);
        };
        frame = window.requestAnimationFrame(draw);
      } catch (error) {
        showFallback(error);
      }
    };

    void initialize();
    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      disposeSceneResources();
      try { renderer?.dispose(); } catch { /* Ignore WebGL context cleanup failures. */ }
      renderer = null;
      host.replaceChildren();
    };
  }, [look, itemPreview, appearance, className]);

  return <div className={`catalog-3d-preview ${className}`} ref={hostRef} role="img" aria-label={itemPreview ? `3D avatar preview showing ${itemPreview.name}` : '3D preview of your equipped Larpblox avatar'} />;
}

/**
 * The unhovered catalog tile is a rendered 3D dummy wearing the item.
 * All tiles share one hidden WebGL renderer and a serialized render queue, so
 * a page full of products does not create a WebGL context for every item.
 */
const dummyThumbnailCache = new Map<string, string>();
let dummyThumbnailRenderer: THREE.WebGLRenderer | null = null;
let dummyThumbnailQueue: Promise<void> = Promise.resolve();
const DUMMY_APPEARANCE: PlayerAppearance = {
  femaleBody: false,
  headColor: '#F5CD30',
  torsoColor: '#0D69AC',
  leftArmColor: '#F5CD30',
  rightArmColor: '#F5CD30',
  leftLegColor: '#287F47',
  rightLegColor: '#287F47',
};

function disposeDummyAvatar(avatar: THREE.Group): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  avatar.traverse((object) => {
    if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.Sprite)) return;
    if (object.geometry) geometries.add(object.geometry);
    const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of objectMaterials) {
      if (!material) continue;
      materials.add(material);
      const map = (material as THREE.MeshStandardMaterial).map;
      if (map && map.userData.larpbloxSharedAssetTexture !== true) textures.add(map);
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
}

async function renderDummyThumbnail(item: CatalogItem): Promise<string> {
  const cached = dummyThumbnailCache.get(item.id);
  if (cached) return cached;
  const operation = dummyThumbnailQueue.then(async () => {
    const alreadyRendered = dummyThumbnailCache.get(item.id);
    if (alreadyRendered) return alreadyRendered;
    const game = await import('@/game/CrossroadsGame');
    if (!dummyThumbnailRenderer) {
      dummyThumbnailRenderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: false,
        powerPreference: 'low-power',
        preserveDrawingBuffer: true,
      });
      dummyThumbnailRenderer.setPixelRatio(1);
      dummyThumbnailRenderer.setSize(144, 160, false);
      dummyThumbnailRenderer.outputColorSpace = THREE.SRGBColorSpace;
      dummyThumbnailRenderer.setClearColor(0x000000, 0);
      dummyThumbnailRenderer.shadowMap.enabled = false;
    }
    const renderer = dummyThumbnailRenderer;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 144 / 160, 0.1, 100);
    camera.position.set(5.2, 3.75, 10.2);
    camera.lookAt(0, 2.75, 0);
    scene.add(new THREE.HemisphereLight('#f2f7ff', '#69717b', 2.2));
    const key = new THREE.DirectionalLight('#ffffff', 2.15);
    key.position.set(4, 8, 6);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#bedcff', 0.95);
    fill.position.set(-5, 3, -4);
    scene.add(fill);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(1.45, 24),
      new THREE.MeshBasicMaterial({ color: '#28394b', transparent: true, opacity: 0.13 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0.015;
    scene.add(ground);

    const equipped = { [item.slot]: item.id } as Partial<Record<CatalogSlot, string | string[] | null>>;
    const avatarLook: CatalogAppearance = {
      equipped: avatarEquippedFromPreview(equipped),
      accessoryColors: {},
      ownedItems: [item.id],
    };
    const avatar = game.makeAvatar(DUMMY_APPEARANCE, avatarLook);
    avatar.rotation.y = 0.14;
    scene.add(avatar);
    try {
      // Let texture loaders finish their first fetch before taking the thumbnail.
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      await new Promise<void>((resolve) => window.setTimeout(resolve, 90));
      renderer.render(scene, camera);
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      renderer.render(scene, camera);
      const dataUrl = renderer.domElement.toDataURL('image/png');
      dummyThumbnailCache.set(item.id, dataUrl);
      return dataUrl;
    } finally {
      disposeDummyAvatar(avatar);
      // The ground is renderer-owned for this single render and is not part of the avatar.
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      scene.clear();
    }
  });
  dummyThumbnailQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

export function CatalogDummyThumbnail({ item, className = '' }: { item: CatalogItem; className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(() => dummyThumbnailCache.get(item.id) ?? null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const host = hostRef.current;
    if (!host || imageUrl || failed) return;
    let active = true;
    const start = () => {
      void renderDummyThumbnail(item).then((url) => {
        if (active) setImageUrl(url);
      }).catch((error) => {
        console.warn(`[Larpblox] Could not render default Catalog preview for ${item.id}.`, error);
        if (active) setFailed(true);
      });
    };
    if (typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          start();
        }
      }, { rootMargin: '180px' });
      observer.observe(host);
      return () => { active = false; observer.disconnect(); };
    }
    start();
    return () => { active = false; };
  }, [item, imageUrl, failed]);
  return <div className={`catalog-dummy-thumbnail ${className}`} ref={hostRef} aria-label={`Default 3D avatar wearing ${item.name}`}>
    {imageUrl ? <img src={imageUrl} alt={`Default-color 3D avatar wearing ${item.name}`} loading="lazy" />
      : <span aria-hidden="true">{failed ? '3D preview unavailable' : 'Rendering 3D dummy…'}</span>}
  </div>;
}

function hex(value: string | undefined, fallback: string): string { return value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback; }

/** Lightweight avatar-wearing-this-item thumbnails avoid spinning up dozens of WebGL contexts in the marketplace grid. */
export function CatalogWornThumbnail({ item, look, appearance }: { item: CatalogItem; look?: PreviewLook; appearance?: PlayerAppearance }) {
  const equipped = { ...(look?.equipped ?? {}) } as Partial<Record<CatalogSlot, string | string[] | null>>;
  if (item.slot === 'hat' || item.slot === 'hair' || item.slot === 'emote' || item.slot === 'front' || item.slot === 'back' || item.slot === 'waist' || item.slot === 'shoulder') {
    const previous = equipped[item.slot];
    const stack = Array.isArray(previous) ? previous : typeof previous === 'string' ? [previous] : [];
    equipped[item.slot] = [...stack.filter(id => id !== item.id), item.id].slice(-(item.slot === 'emote' ? 8 : 3));
  } else equipped[item.slot] = item.id;
  const shirtId = typeof equipped.shirt === 'string' ? equipped.shirt : null;
  const pantsId = typeof equipped.pants === 'string' ? equipped.pants : null;
  const faceId = typeof equipped.face === 'string' ? equipped.face : null;
  const shirtColor = shirtId ? CLOTHING_COLORS[shirtId] ?? '#0D69AC' : appearance?.torsoColor ?? '#0D69AC';
  const pantsColor = pantsId ? CLOTHING_COLORS[pantsId] ?? '#287F47' : appearance?.leftLegColor ?? '#287F47';
  const faceText: Record<string, string> = { 'face-o': ':o', 'face-big-smile': ':D', 'face-sad': ':(', 'face-angry': '>:(', 'face-devilish': '>:)', 'face-happy-eyes': '^_^', 'face-fumo': 'ᗜˬᗜ', 'face-unsure': ':/', 'face-smile': ':-)', 'face-frown': ':-(', 'face-xd': 'XD', 'face-epic': 'B)', 'face-squint': '>.<' };
  const hat = Array.isArray(equipped.hat) ? equipped.hat[0] : equipped.hat;
  const hair = Array.isArray(equipped.hair) ? equipped.hair[0] : equipped.hair;
  const selectedSlot = item.slot;
  const accessoryColor = (id: string | null | undefined, fallback: string) => hex(id ? look?.accessoryColors?.[id] : undefined, fallback);
  const shirtAccent = shirtId?.includes('miku') ? '#35c9c9' : shirtId?.includes('shrine') ? '#bd3044' : shirtId?.includes('lunar') ? '#a8d8ee' : shirtId?.includes('sponge') ? '#9f6323' : shirtId?.includes('tuxedo') ? '#f1f1eb' : '#263746';
  return <svg className="catalog-worn-thumbnail" viewBox="0 0 160 172" role="img" aria-label={`${item.name} shown on an avatar`}>
    <ellipse cx="80" cy="161" rx="38" ry="5" fill="#243345" opacity=".18"/>
    <g stroke="#35434d" strokeWidth="1.4" strokeLinejoin="round">
      <rect x="43" y="79" width="74" height="40" rx="1" fill={shirtColor}/>
      <rect x="25" y="81" width="18" height="40" fill={shirtId ? shirtColor : appearance?.leftArmColor ?? '#F5CD30'}/>
      <rect x="117" y="81" width="18" height="40" fill={shirtId ? shirtColor : appearance?.rightArmColor ?? '#F5CD30'}/>
      <rect x="49" y="120" width="27" height="38" fill={pantsColor}/><rect x="84" y="120" width="27" height="38" fill={pantsColor}/>
      <rect x="49" y="18" width="62" height="56" rx={2} fill={appearance?.headColor ?? '#F5CD30'}/>
      {shirtId?.includes('miku') && <><path d="M76 79 L84 79 L87 108 L80 113 L73 108Z" fill="#35c9c9" stroke="none"/><path d="M55 80 H68 L80 92 L92 80 H105" fill="none" stroke="#edfafa" strokeWidth="3"/></>}
      {shirtId?.includes('shrine') && <><path d="M44 80 H117 L109 118 H52Z" fill="#f3eee4" stroke="none"/><path d="M45 110 H116 L114 119 H47Z" fill="#bd3044" stroke="none"/><path d="M29 82 H41 V119 H29 M119 82 H131 V119 H119" fill="#c63345" stroke="none"/></>}
      {shirtId?.includes('lunar') && <><path d="M76 83 L84 83 L82 102 L80 106 L78 102Z" fill="#a91f38" stroke="none"/><text x="98" y="96" fill="#e7dbbc" stroke="none" fontSize="12" textAnchor="middle">☾</text><rect x="98" y="99" width="8" height="4" fill="#f5f0e4" stroke="none"/></>}
      {shirtId?.includes('sponge') && <><g fill="#ffe99b" stroke="none"><circle cx="58" cy="91" r="2.5"/><circle cx="105" cy="93" r="3"/><circle cx="62" cy="105" r="2"/><circle cx="98" cy="107" r="2.5"/></g><path d="M76 82 L84 82 L82 103 L80 107 L78 103Z" fill="#c62031" stroke="none"/><rect x="43" y="111" width="74" height="7" fill="#9f6323" stroke="none"/></>}
      {shirtId?.includes('rich') && <text x="80" y="103" fill="#239a45" stroke="none" fontSize="14" textAnchor="middle">＄ ＄</text>}
      {shirtId?.includes('guest') && <text x="80" y="101" fill="#fff" stroke="none" fontSize="8" fontWeight="bold" textAnchor="middle">LARPBLOX</text>}
      {shirtId?.includes('shedletsky') && <><text x="80" y="91" fill="#111" stroke="none" fontWeight="bold" fontSize="8" textAnchor="middle">I <tspan fill="#d92737">♥</tspan></text><text x="80" y="103" fill="#111" stroke="none" fontWeight="bold" fontSize="6.5" textAnchor="middle">FRIED CHICKEN</text></>}
      {pantsId?.includes('miku') && <><path d="M60 122 H65 V158 H60 M91 122 H96 V158 H91" fill="none" stroke="#35c9c9" strokeWidth="3"/><path d="M56 122 H104" stroke="#e9ffff" strokeWidth="3"/></>}
      {pantsId?.includes('shrine') && <><rect x="43" y="117" width="74" height="12" fill="#f4eee4" stroke="none"/><path d="M43 128 H117" stroke="#bd3044" strokeWidth="3"/></>}
      {pantsId?.includes('sponge') && <><path d="M49 122 H111 V132 H49Z" fill="#6e441f" stroke="none"/><circle cx="72" cy="128" r="2" fill="#f1c848" stroke="none"/></>}
      {!faceId && <><rect x="61" y="37" width="5" height="6" fill="#263746" stroke="none"/><rect x="94" y="37" width="5" height="6" fill="#263746" stroke="none"/><path d="M70 57 Q80 65 90 57" stroke="#9e563f" fill="none" strokeWidth="2.5"/></>}
      {faceId && <text x="80" y="52" textAnchor="middle" fontSize={faceId === 'face-fumo' ? 11 : 15} fontWeight="bold" fill="#263746" stroke="none">{faceText[faceId] ?? '• •'}</text>}
      {hair && <g fill={accessoryColor(hair, HAIR_COLORS[hair] ?? '#463646')} stroke="none"><path d="M45 38 Q41 8 66 12 Q92 4 114 26 L109 42 L99 26 L69 25 L53 44Z"/>{hair === 'hair-miku' && <><path d="M48 23 Q23 18 30 84 L42 107 L52 37Z"/><path d="M111 22 Q138 17 131 84 L119 106 L108 38Z"/></>}</g>}
      {hat === 'hat-tophat' || hat === 'hat-fedora' || hat === 'hat-rich' ? <g fill={accessoryColor(hat, HAT_COLORS[hat] ?? '#292929')}><rect x="51" y="11" width="58" height="7"/><rect x="62" y="-1" width="36" height="17"/></g> : null}
      {hat === 'hat-crown' && <path d="M50 18 L47 2 L64 13 L80 -2 L96 13 L113 2 L110 18Z" fill={accessoryColor(hat, HAT_COLORS[hat] ?? '#e3bd39')}/>}
      {hat === 'hat-bunny-ears' && <g><rect x="57" y="-8" width="15" height="34" rx="1" fill="#fff"/><rect x="88" y="-8" width="15" height="34" rx="1" fill="#fff"/><rect x="61" y="-4" width="7" height="25" rx="1" fill={accessoryColor('hat-bunny-ears:inner', '#ec9ba9')}/><rect x="92" y="-4" width="7" height="25" rx="1" fill={accessoryColor('hat-bunny-ears:inner', '#ec9ba9')}/></g>}
      {hat === 'hat-shrine-bow' && <g fill={accessoryColor(hat, HAT_COLORS[hat] ?? '#d73544')}><ellipse cx="63" cy="16" rx="15" ry="8"/><ellipse cx="97" cy="16" rx="15" ry="8"/><circle cx="80" cy="16" r="5"/></g>}
      {hat === 'hat-floppy-bow' && <g><ellipse cx="80" cy="16" rx="49" ry="10" fill={accessoryColor(hat, HAT_COLORS[hat] ?? '#514637')}/><path d="M59 16 Q61 1 80 1 Q99 1 101 16Z" fill={accessoryColor(hat, HAT_COLORS[hat] ?? '#514637')}/><g fill="#4db34e"><path d="M70 79 Q54 68 52 80 Q56 90 72 84Z"/><path d="M90 79 Q106 68 108 80 Q104 90 88 84Z"/><rect x="76" y="77" width="8" height="8" rx="1"/><path d="M76 83 L71 100 L78 96 L81 83Z"/><path d="M84 83 L89 100 L82 96 L79 83Z"/></g></g>}
      {hat === 'hat-cone' && <g><path d="M58 18 L77 -6 L83 -6 L102 18Z" fill={accessoryColor(hat, HAT_COLORS[hat] ?? '#ff6a13')}/><path d="M65 9 L95 9 L99 15 L61 15Z" fill="#f7f3e8"/><rect x="53" y="17" width="54" height="5" fill="#25282c"/></g>}
      {hat === 'hat-pot' && <g fill={accessoryColor(hat, HAT_COLORS[hat] ?? '#787e80')}><path d="M58 16 L64 3 H96 L102 16Z"/><rect x="53" y="15" width="54" height="5"/></g>}
      {hat === 'hat-jumperwho-cat-ears' && <g stroke="#2a2028" strokeWidth="2.4" strokeLinejoin="round"><path d="M66 20 C53 12 58 4 65 7 C70 3 76 10 66 20Z" fill="#e994b4"/><path d="M94 20 C81 12 86 4 93 7 C98 3 104 10 94 20Z" fill="#e994b4"/><path d="M66 20 C53 12 58 4 65 7 C70 3 76 10 66 20Z" fill="none"/><path d="M94 20 C81 12 86 4 93 7 C98 3 104 10 94 20Z" fill="none"/><path d="M76 13 Q80 10 84 13" fill="none" strokeWidth="2"/></g>}
      {hat === 'hat-pink-princess' && <path d="M58 18 L68 5 L80 0 L92 5 L102 18Z" fill={accessoryColor(hat, HAT_COLORS[hat] ?? '#ee9dc9')}/>}
      {hat === 'hat-censor' && <rect x="47" y="42" width="66" height="10" fill={accessoryColor(hat, HAT_COLORS[hat] ?? '#08090a')} stroke="none"/>}
      {(hat === 'hat-clockwork-shades' || hat === 'hat-jumperwho-glasses') && <g fill={accessoryColor(hat, HAT_COLORS[hat] ?? '#292c34')} stroke="#263746" strokeWidth="1.5"><rect x="58" y="36" width="21" height="12"/><rect x="81" y="36" width="21" height="12"/><path d="M79 40 H81"/></g>}
      {hat === 'hat-deer-horns' && <g fill="none" stroke={accessoryColor(hat, HAT_COLORS[hat] ?? '#8a5d3a')} strokeWidth="4" strokeLinecap="round"><path d="M64 18 Q58 8 57 0 M59 8 L51 4 M96 18 Q102 8 103 0 M101 8 L109 4"/></g>}
      {selectedSlot === 'icon' && <g><circle cx="127" cy="34" r="16" fill={item.id === 'icon-rich' ? '#f0c82e' : item.id === 'icon-larpblox' ? '#7752a5' : '#fff'} stroke="#35434d"/><text x="127" y="40" fontSize="18" textAnchor="middle" fill="#263746" stroke="none">{item.id === 'icon-larpblox' ? 'L' : item.id === 'icon-rich' ? '$' : item.id === 'icon-fumo' ? 'ᗜ' : item.id === 'icon-fried-chicken' ? '♥' : '✦'}</text></g>}
      {selectedSlot === 'emote' && item.id.includes('cheer') && <path d="M46 85 L23 61 M114 85 L137 61" stroke="#35434d" strokeWidth="6" fill="none"/>}
    </g>
  </svg>;
}
