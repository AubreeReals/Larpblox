import { useCallback, useEffect, useMemo, useState } from 'react';
import { CATALOG_ITEMS, type CatalogCategory, type CatalogItem, type CatalogSlot } from '@workspace/catalog/items';
import type { PlayerAppearance } from '@workspace/api-client-react';
import { CatalogAvatarPreview, CatalogDummyThumbnail } from './CatalogAvatarPreview';
import ProfileIconArt from './ProfileIconArt';
import { loadGuestCatalogState, saveGuestCatalogState } from '@/lib/guestCatalog';
import './CatalogExperience.css';

type EquippedValue = string | string[] | null;
type EquippedItems = Partial<Record<CatalogSlot, EquippedValue>>;
export interface CatalogState {
  currency: number;
  ownedItems: string[];
  equipped: EquippedItems;
  accessoryColors: Record<string, string>;
}
type Account = { id?: string; username: string | null; firstName: string | null } | null;
type Props = { user: Account; appearance?: PlayerAppearance; guestMode?: boolean; onSignIn?: () => void; onNavigate?: (page: 'customization') => void };
type CatalogFilter = 'All Items' | CatalogCategory;
type BrowseSection = 'All Items' | 'Body' | 'Clothing' | 'Accessories' | 'Animations' | 'Profile';
const BROWSE_SECTIONS: Array<{ label: Exclude<BrowseSection, 'All Items'>; options: Array<{ label: string; category: CatalogCategory }> }> = [
  { label: 'Body', options: [{ label: 'Heads', category: 'Heads' }, { label: 'Faces', category: 'Faces' }] },
  { label: 'Clothing', options: [{ label: 'Shirts', category: 'Shirts' }, { label: 'Pants', category: 'Pants' }, { label: 'T-Shirts', category: 'T-Shirts' }] },
  { label: 'Accessories', options: [{ label: 'Head (Hats)', category: 'Hats' }, { label: 'Hair', category: 'Hair' }, { label: 'Front', category: 'Front' }, { label: 'Back', category: 'Back' }, { label: 'Waist', category: 'Waist' }, { label: 'Shoulder', category: 'Shoulder' }] },
  { label: 'Animations', options: [{ label: 'Death', category: 'Death' }, { label: 'Emotes', category: 'Emotes' }, { label: 'Packs', category: 'Packs' }] },
  { label: 'Profile', options: [{ label: 'Icons', category: 'Icons' }] },
];
const INVENTORY_TABS: Array<'All Owned' | CatalogCategory> = ['All Owned', 'Heads', 'Faces', 'Shirts', 'Pants', 'T-Shirts', 'Hats', 'Hair', 'Front', 'Back', 'Waist', 'Shoulder', 'Death', 'Emotes', 'Packs', 'Icons'];
const MULTI_SLOTS = new Set<CatalogSlot>(['hat', 'hair', 'front', 'back', 'waist', 'shoulder', 'emote']);
const MAX_EQUIPPED: Partial<Record<CatalogSlot, number>> = { hat: 3, hair: 3, front: 2, back: 2, waist: 2, shoulder: 2, emote: 8 };
const DEFAULT_COLORS: Record<string, string> = { 'hat-tophat': '#292929', 'hat-fedora': '#6a422b', 'hat-crown': '#e3bd39', 'hat-bunny-ears': '#ec9ba9', 'hat-floppy-bow': '#47b64a', 'hat-winter-cap': '#4B83C3' };
const EMOTICON_FACES: Record<string, string> = { 'face-o': ':o', 'face-big-smile': ':D', 'face-sad': ':(', 'face-angry': '>:(', 'face-devilish': '>:)', 'face-happy-eyes': '^_^', 'face-fumo': 'ᗜˬᗜ', 'face-unsure': ':/' , 'face-cat-sad': ':c', 'face-smile': ':-)', 'face-frown': ':-(', 'face-xd': 'XD', 'face-epic': 'B)', 'face-squint': '>.<' };

function ids(value: EquippedValue | undefined): string[] { return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : typeof value === 'string' && value ? [value] : []; }
function isEquipped(state: CatalogState | null, item: CatalogItem): boolean { return ids(state?.equipped[item.slot]).includes(item.id); }

async function catalogRequest<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/catalog/${path}`, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || `Catalog request failed (${response.status}).`);
  return data;
}

function useCatalogState(active: boolean, guestMode = false) {
  const [state, setState] = useState<CatalogState | null>(null);
  const [loading, setLoading] = useState(active);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    if (!active) { setState(null); setLoading(false); return; }
    setLoading(true);
    try { const next = guestMode ? loadGuestCatalogState() : await catalogRequest<CatalogState>('state'); setState(next); setError(''); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not load your catalog.'); }
    finally { setLoading(false); }
  }, [active, guestMode]);
  useEffect(() => { void refresh(); }, [refresh]);
  const perform = useCallback(async (path: string, body: unknown) => {
    if (guestMode) {
      const next = loadGuestCatalogState();
      const request = body && typeof body === 'object' ? body as Record<string, unknown> : {};
      if (path === 'purchase') {
        const item = typeof request.itemId === 'string' ? CATALOG_ITEMS.find(candidate => candidate.id === request.itemId) : undefined;
        if (!item) throw new Error('Choose a valid catalog item.');
        if (next.ownedItems.includes(item.id)) throw new Error('You already own this item.');
        next.ownedItems.push(item.id);
      } else if (path === 'equip') {
        const slot = request.slot;
        const itemId = typeof request.itemId === 'string' ? request.itemId : request.itemId === null ? null : undefined;
        const item = typeof itemId === 'string' ? CATALOG_ITEMS.find(candidate => candidate.id === itemId) : undefined;
        if (typeof slot !== 'string' || itemId === undefined || (typeof itemId === 'string' && (!item || item.slot !== slot || !next.ownedItems.includes(itemId)))) {
          throw new Error('That item cannot be equipped in this slot.');
        }
        const slotIds = ids(next.equipped[slot as CatalogSlot]);
        if (MULTI_SLOTS.has(slot as CatalogSlot)) {
          next.equipped[slot as CatalogSlot] = request.action === 'unequip'
            ? slotIds.filter(id => id !== itemId)
            : itemId === null ? [] : [...new Set([...slotIds, itemId as string])].slice(0, MAX_EQUIPPED[slot as CatalogSlot] ?? 1);
        } else {
          next.equipped[slot as CatalogSlot] = request.action === 'unequip' ? null : itemId as string | null;
        }
      } else if (path === 'accessory-color') {
        const item = typeof request.itemId === 'string' ? CATALOG_ITEMS.find(candidate => candidate.id === request.itemId) : undefined;
        if (!item?.customizable || !next.ownedItems.includes(item.id) || typeof request.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(request.color)) {
          throw new Error('This accessory color could not be saved.');
        }
        const colorKey = item.customizable === 'inner' ? `${item.id}:inner` : item.id;
        next.accessoryColors[colorKey] = request.color.toUpperCase();
      } else {
        throw new Error('That catalog action is not available.');
      }
      saveGuestCatalogState(next);
      setState(next); setError('');
      return next;
    }
    const next = await catalogRequest<CatalogState>(path, body);
    setState(next); setError(''); return next;
  }, [guestMode]);
  return { state, loading, error, setError, refresh, perform };
}

function CatalogIconArt({ item }: { item: CatalogItem }) {
  return <div className="catalog-art catalog-art-icon is-art" aria-hidden="true"><ProfileIconArt iconId={item.id} className="catalog-icon-svg" /></div>;
}

function CatalogCard({ item, state, appearance, busy, guestMode = false, onPurchase, onEquip, inInventory = false, hoveredItemId, onHover }: {
  item: CatalogItem; state: CatalogState | null; appearance?: PlayerAppearance; busy: string; guestMode?: boolean;
  onPurchase?: (item: CatalogItem) => void; onEquip?: (item: CatalogItem) => void; inInventory?: boolean;
  hoveredItemId: string | null; onHover: (id: string | null) => void;
}) {
  const owned = !!state?.ownedItems.includes(item.id);
  const equipped = isEquipped(state, item);
  const active = hoveredItemId === item.id && item.slot !== 'icon';
  const price = guestMode ? 0 : item.price;
  const handleEnter = () => onHover(item.id);
  return <article className={`catalog-item-card${equipped ? ' is-equipped' : ''}${active ? ' is-previewing' : ''}`} onMouseEnter={handleEnter} onMouseLeave={() => onHover(null)} onFocusCapture={handleEnter} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onHover(null); }}>
    <div className={`catalog-item-preview${active ? ' is-active' : ''}`}>
      {item.slot === 'icon' ? <CatalogIconArt item={item}/> : active
        ? <CatalogAvatarPreview look={state} itemPreview={item} appearance={appearance} className="catalog-card-3d-preview" />
        : <CatalogDummyThumbnail item={item} className={`category-${item.slot}`} />}
    </div>
    <div className="catalog-item-info"><div className="catalog-item-category">{item.category.replace(/s$/, '')}</div><h3>{item.name}</h3><p>{item.description}</p></div>
    <div className="catalog-item-actions"><span className={`catalog-price${price === 0 ? ' is-free' : ''}`}>{price === 0 ? 'FREE' : `${price.toLocaleString()} L$`}</span>
      {inInventory
        ? <button type="button" className={equipped ? 'catalog-action is-secondary' : 'catalog-action'} disabled={busy === item.id} onClick={() => onEquip?.(item)}>{busy === item.id ? 'Saving…' : equipped ? 'Unequip' : 'Equip'}</button>
        : owned
          ? <button type="button" className={equipped ? 'catalog-action is-secondary' : 'catalog-action'} disabled={busy === item.id} onClick={() => onEquip?.(item)}>{busy === item.id ? 'Saving…' : equipped ? 'Equipped' : 'Equip'}</button>
          : item.rewardOnly && !guestMode
            ? <button type="button" className="catalog-action" disabled>{'Defeat Herobrine to unlock'}</button>
            : <button type="button" className="catalog-action" disabled={!!busy || (state !== null && state.currency < price)} onClick={() => onPurchase?.(item)}>{busy === item.id ? 'Getting…' : price === 0 ? 'Get free' : 'Buy'}</button>}
    </div>
  </article>;
}

export function CatalogPage({ user, appearance, guestMode = false, onSignIn, onNavigate }: Props) {
  const catalog = useCatalogState(!!user || guestMode, guestMode);
  const [query, setQuery] = useState('');
  const [browseSection, setBrowseSection] = useState<BrowseSection>('All Items');
  const [category, setCategory] = useState<CatalogFilter>('All Items');
  const [sort, setSort] = useState<'featured' | 'price-low' | 'price-high' | 'name'>('featured');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const section = BROWSE_SECTIONS.find(entry => entry.label === browseSection);
    const matching = CATALOG_ITEMS.filter(item => {
      const sectionMatch = !section || section.options.some(option => option.category === item.category);
      const categoryMatch = category === 'All Items' || item.category === category;
      return sectionMatch && categoryMatch && (!q || `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(q));
    });
    if (sort === 'price-low') return matching.sort((a,b) => a.price-b.price || a.name.localeCompare(b.name));
    if (sort === 'price-high') return matching.sort((a,b) => b.price-a.price || a.name.localeCompare(b.name));
    if (sort === 'name') return matching.sort((a,b) => a.name.localeCompare(b.name));
    return matching;
  }, [query, browseSection, category, sort]);
  const buy = async (item: CatalogItem) => {
    setBusy(item.id); setNotice(''); catalog.setError('');
    try { await catalog.perform('purchase', { itemId: item.id }); setNotice(`${item.name} added to your inventory.`); }
    catch (error) { catalog.setError(error instanceof Error ? error.message : 'Purchase failed.'); }
    finally { setBusy(''); }
  };
  const equip = async (item: CatalogItem) => {
    const currentlyEquipped = isEquipped(catalog.state, item);
    const slotIds = ids(catalog.state?.equipped[item.slot]);
    if (!currentlyEquipped && MULTI_SLOTS.has(item.slot) && slotIds.length >= (MAX_EQUIPPED[item.slot] ?? 1)) { catalog.setError(`You can equip up to ${MAX_EQUIPPED[item.slot]} ${item.slot} items at once.`); return; }
    setBusy(item.id); setNotice(''); catalog.setError('');
    try { await catalog.perform('equip', { slot: item.slot, itemId: item.id, action: currentlyEquipped ? 'unequip' : 'equip' }); setNotice(`${currentlyEquipped ? 'Unequipped' : 'Equipped'} ${item.name}.`); }
    catch (error) { catalog.setError(error instanceof Error ? error.message : 'Equipment could not be saved.'); }
    finally { setBusy(''); }
  };
  const counts = useMemo(() => ({ owned: catalog.state?.ownedItems.length ?? 0 }), [catalog.state]);
  return <main className="portal-content catalog-page">
    <div className="page-title catalog-page-title"><div><span className="eyebrow">LARPBLOX MARKETPLACE</span><h1>Catalog</h1><p>Preview items on a default 3D dummy, then hover to try them on with your own avatar.</p></div><div className="catalog-balance"><span>{guestMode ? 'GUEST CATALOG' : 'YOUR BALANCE'}</span><strong>{user ? `${(catalog.state?.currency ?? 0).toLocaleString()} L$` : guestMode ? 'Free items' : 'Sign in'}</strong><small>{catalog.loading ? 'Loading balance…' : `${counts.owned} items owned`}</small></div></div>
    {!user && !guestMode ? <section className="catalog-signin classic-panel"><h2>Save your inventory</h2><p>Sign in to buy and save items to your Larpblox account.</p><button className="classic-button" type="button" onClick={onSignIn}>Sign in to continue</button></section> : <>
      <section className="catalog-toolbar" aria-label="Catalog controls"><label className="catalog-search"><span>Search catalog</span><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Try “Miku”, “hat”, “face”…"/></label><label><span>Sort by</span><select value={sort} onChange={e => setSort(e.target.value as typeof sort)}><option value="featured">Featured</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="name">Name: A–Z</option></select></label></section>
      <nav className="catalog-browse-sections" aria-label="Catalog departments">{(['All Items', ...BROWSE_SECTIONS.map(section => section.label)] as BrowseSection[]).map(section => <button key={section} type="button" className={browseSection === section ? 'is-selected' : ''} aria-pressed={browseSection === section} onClick={() => {setBrowseSection(section);setCategory('All Items');setHoveredItemId(null);}}>{section}</button>)}</nav>
      {browseSection !== 'All Items' && <nav className="catalog-subcategories" aria-label={`${browseSection} categories`}><button type="button" className={category === 'All Items' ? 'is-selected' : ''} aria-pressed={category === 'All Items'} onClick={() => setCategory('All Items')}>All {browseSection}</button>{(BROWSE_SECTIONS.find(section => section.label === browseSection)?.options ?? []).map(option => <button key={option.category} type="button" className={category === option.category ? 'is-selected' : ''} aria-pressed={category === option.category} onClick={() => {setCategory(option.category);setHoveredItemId(null);}}>{option.label}</button>)}</nav>}
      <div className="catalog-results-line"><span>{items.length} item{items.length === 1 ? '' : 's'}</span><button type="button" onClick={() => {setQuery('');setBrowseSection('All Items');setCategory('All Items');setSort('featured');setHoveredItemId(null);}}>Reset filters</button></div>
      {catalog.error && <p className="catalog-feedback is-error" role="alert">{catalog.error}<button type="button" onClick={() => void catalog.refresh()}>Retry</button></p>}
      {notice && <p className="catalog-feedback is-success" role="status">{notice} <button type="button" onClick={() => onNavigate?.('customization')}>Customize character</button></p>}
      {catalog.loading ? <div className="catalog-loading" role="status">Loading your catalog…</div> : items.length ? <div className="catalog-grid">{items.map(item => <CatalogCard key={item.id} item={item} state={catalog.state} appearance={appearance} busy={busy} guestMode={guestMode} hoveredItemId={hoveredItemId} onHover={setHoveredItemId} onPurchase={buy} onEquip={equip}/>)}</div> : <div className="catalog-empty"><strong>No items found</strong><span>Try a different search or category.</span></div>}
    </>}
    <div className="catalog-note"><strong>Live 3D try-on.</strong><span>Non-icon items use the Crossroads avatar model in the preview instead of a flat catalog image.</span></div>
  </main>;
}

export function CharacterInventory({ user, appearance, guestMode = false, onCatalogStateChange }: { user: Account; appearance?: PlayerAppearance; guestMode?: boolean; onCatalogStateChange?: (state: CatalogState | null) => void }) {
  const catalog = useCatalogState(!!user || guestMode, guestMode);
  const [category, setCategory] = useState<(typeof INVENTORY_TABS)[number]>('All Owned');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('');
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => { onCatalogStateChange?.(catalog.state); }, [catalog.state, onCatalogStateChange]);
  const items = useMemo(() => {
    const owned = new Set(catalog.state?.ownedItems ?? []);
    const q = query.trim().toLowerCase();
    return CATALOG_ITEMS.filter(item => owned.has(item.id) && (category === 'All Owned' || item.category === category) && (!q || `${item.name} ${item.category}`.toLowerCase().includes(q)));
  }, [catalog.state, category, query]);
  const equip = async (item: CatalogItem) => {
    const currentlyEquipped = isEquipped(catalog.state, item);
    const slotIds = ids(catalog.state?.equipped[item.slot]);
    if (!currentlyEquipped && MULTI_SLOTS.has(item.slot) && slotIds.length >= (MAX_EQUIPPED[item.slot] ?? 1)) { catalog.setError(`You can equip up to ${MAX_EQUIPPED[item.slot]} ${item.slot} items at once.`); return; }
    setBusy(item.id); setNotice(''); catalog.setError('');
    try { await catalog.perform('equip', { slot: item.slot, itemId: item.id, action: currentlyEquipped ? 'unequip' : 'equip' }); setNotice(`${currentlyEquipped ? 'Unequipped' : 'Equipped'} ${item.name}.`); }
    catch (error) { catalog.setError(error instanceof Error ? error.message : 'Equipment could not be saved.'); }
    finally { setBusy(''); }
  };
  const recolor = async (item: CatalogItem, color: string) => {
    if (!item.customizable) return;
    try { await catalog.perform('accessory-color', { itemId: item.id, color }); }
    catch (error) { catalog.setError(error instanceof Error ? error.message : 'Color could not be saved.'); }
  };
  if (!user && !guestMode) return <section className="character-inventory"><h2>Inventory &amp; appearance</h2><p>Sign in to save your purchases and equipped items.</p></section>;
  return <section className="character-inventory" aria-labelledby="inventory-heading"><div className="character-inventory-heading"><div><span className="eyebrow">YOUR ITEMS</span><h2 id="inventory-heading">Inventory &amp; appearance</h2><p>The 3D preview above is your shared in-game avatar. Equipping an item updates that same preview.</p></div><strong>{catalog.state?.ownedItems.length ?? 0} owned</strong></div>
    <div className="inventory-controls"><label><span>Search owned items</span><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search your inventory…"/></label><div className="inventory-tabs" role="tablist" aria-label="Inventory categories">{INVENTORY_TABS.map(tab => <button type="button" role="tab" aria-selected={category===tab} className={category===tab?'active':''} key={tab} onClick={() => setCategory(tab)}>{tab}</button>)}</div></div>
    {catalog.loading ? <div className="catalog-loading">Loading saved inventory…</div> : items.length ? <div className="catalog-grid inventory-grid">{items.map(item => <div className="inventory-card-wrap" key={item.id}><CatalogCard item={item} state={catalog.state} appearance={appearance} busy={busy} guestMode={guestMode} hoveredItemId={hoveredItemId} onHover={setHoveredItemId} onEquip={equip} inInventory/><div className="inventory-extra">{item.customizable && <label>{item.customizable === 'inner' ? 'Inner ear color' : item.slot === 'hair' ? 'Hair color' : 'Accessory color'} <input type="color" value={catalog.state?.accessoryColors[item.customizable === 'inner' ? `${item.id}:inner` : item.id] ?? DEFAULT_COLORS[item.id] ?? '#8156a7'} onChange={e => void recolor(item,e.target.value)}/></label>}{item.slot==='emote' && <button type="button" onClick={() => setNotice(`${item.name} is available in the equipped emote wheel. Press G in Crossroads.`)}>Emote info</button>}</div></div>)}</div> : <div className="catalog-empty"><strong>This tab is empty</strong><span>Get a free item in Catalog, then return here to equip it.</span></div>}
    {catalog.error && <p className="catalog-feedback is-error" role="alert">{catalog.error}<button type="button" onClick={() => void catalog.refresh()}>Retry</button></p>}{notice && <p className="catalog-feedback" role="status">{notice}</p>}
  </section>;
}
