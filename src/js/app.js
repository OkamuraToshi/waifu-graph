import { IMPORT_LIMITS, TRAIT_FIELDS, TRAIT_LABELS } from './constants.js';
import { CUSTOM_DATA_PROVIDER, DEFAULT_DATA_PROVIDER, getDataProvider, listDataProviders, searchDataProvider } from './api-providers.js';
import { createCharacter } from './data.js';
import { GraphCanvas } from './graph.js';
import { hasProviderAgreement, normalizeProviderAgreements, providerAgreementKey, recordProviderAgreement } from './provider-consent.js';
import { downloadText, loadSavedGraph, parseImportedGraph, saveGraph } from './storage.js';

const $ = (selector, parent = document) => parent.querySelector(selector);
const escapeHTML = (value = '') => String(value).replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]));
const traitEntries = (character) => [{ key: 'source', value: character.source }, ...TRAIT_FIELDS.map((key) => ({ key, value: character.traits?.[key] })).filter((item) => item.value)];
const APPEARANCE_SELECT_FIELDS = ['hair_color', 'eye_color', 'ear_type', 'clothes_color', 'race'];

class WaifuGraphApp {
  constructor() {
    this.elements = {
      canvas: $('#graph-canvas'), add: $('#add-character'), emptyAdd: $('#empty-add-character'), dialog: $('#character-dialog'), form: $('#character-form'), minimize: $('#minimize-dialog'), close: $('#close-dialog'), cancel: $('#cancel-dialog'),
      name: $('#character-name'), results: $('#api-results'), suggestionHint: $('#api-suggestion-hint'), inspector: $('#inspector'), context: $('#context-menu'), empty: $('#graph-empty'), count: $('#character-count'), saveState: $('#save-state'),
      minStrength: $('#edge-strength'), strengthValue: $('#edge-strength-value'), clusterSimilarity: $('#cluster-similarity'), clusterValue: $('#cluster-similarity-value'), repulsionStrength: $('#node-cluster-repulsion'), repulsionValue: $('#node-cluster-repulsion-value'), edgeApproachStrength: $('#edge-approximation'), edgeApproachValue: $('#edge-approximation-value'), topN: $('#top-n'), topNValue: $('#top-n-value'), trait: $('#trait-filter'), favorites: $('#favorites-only'), showHidden: $('#toggle-hidden'), onlyHidden: $('#only-hidden'), autoLayout: $('#auto-layout'), thirdPartyData: $('#third-party-data'), dataProvider: $('#data-provider'), customProviderGroup: $('#custom-provider-group'), customProviderUrl: $('#custom-provider-url'),
      importButton: $('#import-data'), importFile: $('#import-file'), exportButton: $('#export-data'), figureButton: $('#export-figure'), imageExportDialog: $('#image-export-dialog'), confirmImageExport: $('#confirm-image-export'), providerTermsDialog: $('#provider-terms-dialog'), providerTermsTitle: $('#provider-terms-title'), providerTermsName: $('#provider-terms-name'), providerTermsLink: $('#provider-terms-link'), providerTermsCustomNote: $('#provider-terms-custom-note'), providerTermsConfirmation: $('#provider-terms-confirmation'), confirmProviderTerms: $('#confirm-provider-terms'), recenter: $('#recenter-graph'), resetGraph: $('#reset-graph'), clearFilters: $('#clear-filters'), toast: $('#toast-region'),
    };
    const saved = loadSavedGraph();
    const savedMode = saved?.settings?.hiddenMode ?? (saved?.settings?.showHidden ? 'all' : 'visible');
    this.characters = saved ? saved.characters : [];
    const savedProvider = getDataProvider(saved?.settings?.dataProvider) ? saved.settings.dataProvider : DEFAULT_DATA_PROVIDER;
    const savedProviderDetails = getDataProvider(savedProvider);
    const acceptedProviderTerms = normalizeProviderAgreements(saved?.settings?.acceptedProviderTerms);
    this.settings = {
      hiddenMode: ['visible', 'all', 'only'].includes(savedMode) ? savedMode : 'visible',
      autoLayout: saved?.settings?.autoLayout !== false,
      allowThirdPartyData: saved?.settings?.allowThirdPartyData === true && hasProviderAgreement(savedProviderDetails, acceptedProviderTerms),
      dataProvider: savedProvider,
      customProviderUrl: String(saved?.settings?.customProviderUrl || '').trim().slice(0, IMPORT_LIMITS.maxImageUrlLength),
      acceptedProviderTerms,
    };
    this.filters = { minStrength: 1, clusterSimilarity: 3, repulsionStrength: 100, edgeApproachStrength: 100, topN: 0, trait: '', favoritesOnly: false, hiddenMode: this.settings.hiddenMode };
    this.editingId = null;
    this.hovered = null;
    this.providerResults = [];
    this.providerSearch = null;
    this.providerAbort = null;
    this.pendingProviderAgreement = null;
    this.searchRequestId = 0;
    this.populateDataProviders();
    this.graph = new GraphCanvas(this.elements.canvas, {
      onSelection: (selection) => { this.selection = selection; this.renderInspector(); },
      onHover: (hover) => { this.hovered = hover; if (!this.selection) this.renderInspector(); },
      onContextMenu: (character, x, y) => this.openContextMenu(character, x, y),
      onInteraction: () => this.closeContextMenu(),
      onGraphChange: ({ nodes }) => this.updateGraphSummary(nodes.length),
      onPositionChange: () => this.persist(),
    });
    this.bindEvents();
    this.restoreSettings();
    this.updateGraph();
    this.renderInspector();
  }

  bindEvents() {
    this.elements.add.addEventListener('click', () => this.openCharacterDialog());
    this.elements.emptyAdd?.addEventListener('click', () => this.openCharacterDialog());
    this.elements.minimize.addEventListener('click', () => this.setDialogMinimized(!this.elements.dialog.classList.contains('is-minimized')));
    this.elements.close.addEventListener('click', () => this.closeDialog());
    this.elements.cancel.addEventListener('click', () => this.closeDialog());
    this.elements.form.addEventListener('submit', (event) => this.saveCharacter(event));
    this.elements.name.addEventListener('input', () => this.queueProviderSearch());
    this.elements.results.addEventListener('click', (event) => {
      const button = event.target.closest('[data-provider-index]');
      if (button) this.chooseProviderResult(this.providerResults?.[Number(button.dataset.providerIndex)]);
    });
    this.elements.results.addEventListener('scroll', () => this.loadMoreProviderResults());
    this.elements.form.addEventListener('change', (event) => {
      const select = event.target.closest('[data-appearance-select]');
      if (select) this.syncOtherAppearanceField(select);
    });
    this.elements.dialog.addEventListener('cancel', (event) => event.preventDefault());
    this.bindDialogDrag();

    this.elements.minStrength.addEventListener('input', () => this.updateFilters());
    this.elements.clusterSimilarity.addEventListener('input', () => this.updateFilters());
    this.elements.repulsionStrength.addEventListener('input', () => this.updateFilters());
    this.elements.edgeApproachStrength.addEventListener('input', () => this.updateFilters());
    this.elements.topN.addEventListener('input', () => this.updateFilters());
    this.elements.trait.addEventListener('input', () => this.updateFilters());
    this.elements.favorites.addEventListener('change', () => this.updateFilters());
    this.elements.clearFilters.addEventListener('click', () => this.resetFilters());
    this.elements.showHidden.addEventListener('click', () => {
      this.setHiddenMode(this.settings.hiddenMode === 'all' ? 'visible' : 'all');
    });
    this.elements.onlyHidden.addEventListener('click', () => this.setHiddenMode(this.settings.hiddenMode === 'only' ? 'visible' : 'only'));
    this.elements.autoLayout.addEventListener('change', () => {
      this.settings.autoLayout = this.elements.autoLayout.checked;
      this.graph.setAutoLayout(this.settings.autoLayout); this.persist();
    });
    this.elements.thirdPartyData.addEventListener('change', async () => {
      if (!this.elements.thirdPartyData.checked) {
        this.settings.allowThirdPartyData = false;
        this.hideProviderResults(); this.syncThirdPartyControls(); this.persist();
        this.toast('Third-party character suggestions disabled.');
        return;
      }
      const agreed = await this.requestProviderAgreement(this.settings.dataProvider);
      if (!agreed) {
        this.elements.thirdPartyData.checked = false;
        this.settings.allowThirdPartyData = false;
        this.syncThirdPartyControls(); this.persist();
        this.toast('Third-party access remains disabled until you confirm the provider terms and permissions.', 'error');
        return;
      }
      this.settings.allowThirdPartyData = true;
      this.hideProviderResults(); this.syncThirdPartyControls(); this.persist();
      this.toast(`Third-party suggestions enabled for ${getDataProvider(this.settings.dataProvider)?.label || 'the selected provider'}.`);
      this.queueProviderSearch();
    });
    this.elements.dataProvider.addEventListener('change', async () => {
      const previousProvider = this.settings.dataProvider;
      const nextProvider = getDataProvider(this.elements.dataProvider.value);
      if (!nextProvider) { this.elements.dataProvider.value = previousProvider; return; }
      if (this.settings.allowThirdPartyData && !await this.requestProviderAgreement(nextProvider.id)) {
        this.elements.dataProvider.value = previousProvider;
        this.syncThirdPartyControls();
        this.toast(`${nextProvider.label} was not selected because its terms and permissions were not confirmed.`, 'error');
        return;
      }
      this.settings.dataProvider = nextProvider.id;
      this.hideProviderResults(); this.syncThirdPartyControls(); this.persist(); this.queueProviderSearch();
    });
    this.elements.customProviderUrl.addEventListener('change', () => {
      this.settings.customProviderUrl = this.elements.customProviderUrl.value.trim().slice(0, IMPORT_LIMITS.maxImageUrlLength);
      this.elements.customProviderUrl.value = this.settings.customProviderUrl;
      this.hideProviderResults(); this.persist(); this.queueProviderSearch();
    });
    this.elements.recenter.addEventListener('click', () => { this.graph.recenter(); this.persist(); });
    this.elements.importButton.addEventListener('click', () => this.elements.importFile.click());
    this.elements.importFile.addEventListener('change', () => this.importData());
    this.elements.exportButton.addEventListener('click', () => this.exportData());
    this.elements.figureButton.addEventListener('click', () => this.openImageExportNotice());
    this.elements.imageExportDialog.addEventListener('close', () => {
      if (this.elements.imageExportDialog.returnValue === 'confirm') this.exportFigure();
    });
    this.elements.providerTermsConfirmation.addEventListener('change', () => {
      this.elements.confirmProviderTerms.disabled = !this.elements.providerTermsConfirmation.checked;
    });
    this.elements.providerTermsDialog.addEventListener('close', () => this.completeProviderAgreement());
    this.elements.resetGraph.addEventListener('click', () => this.resetGraph());
    this.elements.context.addEventListener('click', (event) => this.handleContextAction(event));
    const closePopoversOutside = (event) => {
      if (!this.elements.context.contains(event.target)) this.closeContextMenu();
      if (event.target !== this.elements.name && !this.elements.results.contains(event.target)) this.hideProviderResults();
    };
    document.addEventListener('pointerdown', closePopoversOutside, true);
    document.addEventListener('pointerup', closePopoversOutside, true);
    document.addEventListener('click', closePopoversOutside, true);
    document.addEventListener('contextmenu', closePopoversOutside, true);
    document.addEventListener('wheel', closePopoversOutside, { capture: true, passive: true });
    document.addEventListener('focusin', closePopoversOutside, true);
    window.addEventListener('blur', () => { this.closeContextMenu(); this.hideProviderResults(); });
    window.addEventListener('resize', () => this.keepDialogOnScreen());
    this.elements.inspector.addEventListener('click', (event) => {
      const target = event.target.closest('[data-select-character]');
      if (target) this.graph.selectNode(target.dataset.selectCharacter);
    });
    window.addEventListener('keydown', (event) => { if (event.key === 'Escape') { this.closeContextMenu(); this.hideProviderResults(); } });
  }

  populateDataProviders() {
    this.elements.dataProvider.replaceChildren(...listDataProviders().map((provider) => {
      const option = document.createElement('option'); option.value = provider.id; option.textContent = provider.label; return option;
    }));
  }

  requestProviderAgreement(providerId) {
    const provider = getDataProvider(providerId);
    if (!provider) return Promise.resolve(false);
    if (hasProviderAgreement(provider, this.settings.acceptedProviderTerms)) return Promise.resolve(true);
    if (this.pendingProviderAgreement) return Promise.resolve(false);

    this.elements.providerTermsTitle.textContent = `Confirm ${provider.label} terms and permissions`;
    this.elements.providerTermsName.textContent = provider.label;
    this.elements.providerTermsLink.hidden = !provider.termsUrl;
    this.elements.providerTermsLink.href = provider.termsUrl || '#';
    this.elements.providerTermsLink.textContent = `Review ${provider.label} terms of use`;
    this.elements.providerTermsCustomNote.hidden = Boolean(provider.termsUrl);
    this.elements.providerTermsConfirmation.checked = false;
    this.elements.confirmProviderTerms.disabled = true;
    this.elements.providerTermsDialog.returnValue = 'cancel';

    return new Promise((resolve) => {
      this.pendingProviderAgreement = { provider, key: providerAgreementKey(provider), resolve };
      this.elements.providerTermsDialog.showModal();
    });
  }

  completeProviderAgreement() {
    const pending = this.pendingProviderAgreement;
    if (!pending) return;
    const agreed = this.elements.providerTermsDialog.returnValue === 'agree' && this.elements.providerTermsConfirmation.checked;
    if (agreed) this.settings.acceptedProviderTerms = recordProviderAgreement(pending.provider, this.settings.acceptedProviderTerms);
    this.pendingProviderAgreement = null;
    pending.resolve(agreed);
  }

  restoreSettings() {
    this.elements.autoLayout.checked = this.settings.autoLayout;
    this.elements.thirdPartyData.checked = this.settings.allowThirdPartyData;
    this.elements.dataProvider.value = this.settings.dataProvider;
    this.elements.customProviderUrl.value = this.settings.customProviderUrl;
    this.syncThirdPartyControls(); this.syncControls(); this.graph.setAutoLayout(this.settings.autoLayout);
  }

  syncThirdPartyControls() {
    const provider = getDataProvider(this.settings.dataProvider) || getDataProvider(DEFAULT_DATA_PROVIDER);
    const enabled = this.settings.allowThirdPartyData;
    this.elements.dataProvider.disabled = !enabled;
    this.elements.customProviderGroup.hidden = !provider?.requiresEndpoint;
    this.elements.customProviderUrl.disabled = !enabled;
    this.elements.name.placeholder = enabled ? `Search ${provider?.label || 'the selected provider'} or enter manually` : 'Enter a character name manually';
    this.elements.suggestionHint.textContent = enabled
      ? `Suggestions use ${provider?.label || 'the selected provider'}. You are responsible for accepting its terms and privacy practices.`
      : 'Third-party suggestions are disabled. Enable them in Preferences or enter the character manually.';
  }

  setHiddenMode(mode) {
    this.closeContextMenu();
    this.settings.hiddenMode = mode;
    this.filters.hiddenMode = mode;
    this.syncControls(); this.persist(); this.graph.setFilters(this.filters);
  }

  syncControls() {
    const characterCount = this.characters.length;
    const topNSteps = Math.max(0, characterCount - 1);
    this.elements.topN.max = String(topNSteps);
    if (this.filters.topN >= characterCount) this.filters.topN = 0;
    this.elements.minStrength.value = String(this.filters.minStrength);
    this.elements.clusterSimilarity.value = String(this.filters.clusterSimilarity);
    this.elements.repulsionStrength.value = String(this.filters.repulsionStrength);
    this.elements.edgeApproachStrength.value = String(this.filters.edgeApproachStrength);
    // The first slider position means every character. Each following step removes one.
    this.elements.topN.value = String(this.filters.topN ? characterCount - this.filters.topN : 0);
    this.elements.trait.value = this.filters.trait;
    this.elements.favorites.checked = this.filters.favoritesOnly;
    this.elements.strengthValue.value = `${this.filters.minStrength}+`;
    this.elements.clusterValue.value = `${this.filters.clusterSimilarity} shared`;
    this.elements.repulsionValue.value = `${this.filters.repulsionStrength}%`;
    this.elements.edgeApproachValue.value = `${this.filters.edgeApproachStrength}%`;
    this.elements.topNValue.value = this.filters.topN ? `Top ${this.filters.topN}` : 'All';
    this.elements.showHidden.textContent = this.settings.hiddenMode === 'all' ? 'Hide hidden characters' : 'Show hidden characters';
    this.elements.onlyHidden.textContent = this.settings.hiddenMode === 'only' ? 'Show visible characters' : 'Show only hidden characters';
    this.elements.showHidden.setAttribute('aria-pressed', String(this.settings.hiddenMode === 'all'));
    this.elements.onlyHidden.setAttribute('aria-pressed', String(this.settings.hiddenMode === 'only'));
  }

  updateFilters() {
    this.closeContextMenu();
    this.filters.minStrength = Number(this.elements.minStrength.value);
    this.filters.clusterSimilarity = Number(this.elements.clusterSimilarity.value);
    this.filters.repulsionStrength = Number(this.elements.repulsionStrength.value);
    this.filters.edgeApproachStrength = Number(this.elements.edgeApproachStrength.value);
    const topNStep = Number(this.elements.topN.value);
    this.filters.topN = topNStep ? this.characters.length - topNStep : 0;
    this.filters.trait = this.elements.trait.value.trim();
    this.filters.favoritesOnly = this.elements.favorites.checked;
    this.syncControls(); this.graph.setFilters(this.filters);
  }

  resetFilters() {
    this.closeContextMenu();
    this.filters = { minStrength: 1, clusterSimilarity: 3, repulsionStrength: 100, edgeApproachStrength: 100, topN: 0, trait: '', favoritesOnly: false, hiddenMode: this.settings.hiddenMode };
    this.syncControls(); this.graph.setFilters(this.filters);
  }

  updateGraph() {
    this.syncControls();
    this.graph.setCharacters(this.characters);
    this.graph.setFilters(this.filters);
    this.elements.empty.hidden = this.characters.length > 0;
    this.persist(false);
  }

  updateGraphSummary(shown) { this.elements.count.textContent = `${this.characters.length} character${this.characters.length === 1 ? '' : 's'} · ${shown} shown`; }

  persist(announce = true) {
    saveGraph(this.characters, this.settings);
    if (announce) {
      this.elements.saveState.textContent = 'Saved locally';
      clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(() => { this.elements.saveState.textContent = 'Local-first'; }, 1400);
    }
  }

  openCharacterDialog(character = null) {
    if (this.elements.dialog.open) { this.restoreCharacterDialog(); return; }
    this.closeContextMenu();
    this.editingId = character?.id ?? null;
    this.elements.form.reset(); this.elements.form.dataset.apiId = ''; this.elements.form.dataset.apiRetrieved = 'false'; this.elements.form.dataset.apiProvider = '';
    this.resetOtherAppearanceFields(); this.hideProviderResults();
    $('#dialog-title').textContent = character ? 'Edit character' : 'Add a character';
    if (character) {
      const set = (name, value) => this.setFormField(name, value);
      set('name', character.name); set('source', character.source); set('comment', character.comment);
      for (const field of TRAIT_FIELDS) set(field, character.traits?.[field]);
      set('image', character.api?.image); this.elements.form.elements.favorite.checked = character.favorite;
      this.elements.form.dataset.apiId = character.api?.id ?? ''; this.elements.form.dataset.apiRetrieved = String(Boolean(character.api?.retrieved)); this.elements.form.dataset.apiProvider = character.api?.provider ?? '';
    }
    this.setDialogMinimized(false);
    this.elements.dialog.show();
    requestAnimationFrame(() => { this.keepDialogOnScreen(); this.elements.name.focus(); });
  }

  closeDialog() {
    this.closeContextMenu(); this.hideProviderResults();
    this.elements.dialog.classList.remove('is-minimized');
    this.elements.minimize.textContent = '−'; this.elements.minimize.setAttribute('aria-label', 'Minimize form'); this.elements.minimize.title = 'Minimize form';
    if (this.elements.dialog.open) this.elements.dialog.close();
  }

  setDialogMinimized(minimized) {
    const dialog = this.elements.dialog;
    dialog.classList.toggle('is-minimized', minimized);
    this.elements.minimize.textContent = minimized ? '□' : '−';
    this.elements.minimize.setAttribute('aria-label', minimized ? 'Restore form' : 'Minimize form');
    this.elements.minimize.title = minimized ? 'Restore form' : 'Minimize form';
    if (dialog.open) requestAnimationFrame(() => this.keepDialogOnScreen());
  }

  restoreCharacterDialog() {
    this.setDialogMinimized(false);
    this.keepDialogOnScreen();
    this.elements.name.focus({ preventScroll: true });
  }

  keepDialogOnScreen() {
    const dialog = this.elements.dialog;
    if (!dialog.open) return;
    const rect = dialog.getBoundingClientRect();
    const maxX = Math.max(16, window.innerWidth - dialog.offsetWidth - 16);
    const maxY = Math.max(16, window.innerHeight - dialog.offsetHeight - 16);
    const left = Math.max(16, Math.min(maxX, rect.left));
    const top = Math.max(16, Math.min(maxY, rect.top));
    if (Math.abs(left - rect.left) > 0.5 || Math.abs(top - rect.top) > 0.5) {
      dialog.style.margin = '0'; dialog.style.transform = 'none'; dialog.style.left = `${left}px`; dialog.style.top = `${top}px`;
    }
  }

  resetOtherAppearanceFields() {
    this.elements.form.querySelectorAll('[data-other-for]').forEach((field) => { field.value = ''; field.hidden = true; field.disabled = true; });
  }

  syncOtherAppearanceField(select) {
    const otherField = this.elements.form.querySelector(`[data-other-for="${select.name}"]`);
    if (!otherField) return;
    const isOther = select.value === 'other';
    otherField.hidden = !isOther;
    otherField.disabled = !isOther;
    if (!isOther) otherField.value = '';
  }

  setFormField(name, value) {
    const field = this.elements.form.elements.namedItem(name);
    if (!field) return;
    const text = value || '';
    if (APPEARANCE_SELECT_FIELDS.includes(name) && field.matches('select')) {
      const knownValue = [...field.options].some((option) => option.value === text);
      field.value = text && !knownValue ? 'other' : text;
      this.syncOtherAppearanceField(field);
      if (field.value === 'other') this.elements.form.querySelector(`[data-other-for="${name}"]`).value = text;
      return;
    }
    field.value = text;
  }

  bindDialogDrag() {
    const header = $('#dialog-drag-handle'); let drag = null;
    header.addEventListener('pointerdown', (event) => {
      if (event.target.closest('button')) return;
      const rect = this.elements.dialog.getBoundingClientRect();
      drag = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
      header.setPointerCapture(event.pointerId); header.classList.add('dragging');
    });
    header.addEventListener('pointermove', (event) => {
      if (!drag) return;
      const maxX = Math.max(16, window.innerWidth - this.elements.dialog.offsetWidth - 16);
      const maxY = Math.max(16, window.innerHeight - this.elements.dialog.offsetHeight - 16);
      this.elements.dialog.style.margin = '0'; this.elements.dialog.style.transform = 'none'; this.elements.dialog.style.left = `${Math.max(16, Math.min(maxX, drag.left + event.clientX - drag.x))}px`;
      this.elements.dialog.style.top = `${Math.max(16, Math.min(maxY, drag.top + event.clientY - drag.y))}px`;
    });
    const end = () => { drag = null; header.classList.remove('dragging'); };
    header.addEventListener('pointerup', end); header.addEventListener('pointercancel', end);
  }

  queueProviderSearch() {
    const query = this.elements.name.value.trim();
    const provider = getDataProvider(this.settings.dataProvider);
    this.hideProviderResults();
    if (!this.settings.allowThirdPartyData || !provider || query.length < provider.minimumQueryLength) return;
    if (provider.requiresEndpoint && !this.settings.customProviderUrl) return;
    this.searchTimer = setTimeout(() => this.searchProvider(query), 360);
  }

  async searchProvider(query) {
    const provider = getDataProvider(this.settings.dataProvider);
    if (!this.settings.allowThirdPartyData || !provider) return;
    const providerId = provider.id;
    const endpoint = provider.requiresEndpoint ? this.settings.customProviderUrl : '';
    const requestId = ++this.searchRequestId;
    const controller = new AbortController();
    this.providerAbort = controller;
    this.providerResults = [];
    this.providerSearch = null;
    this.elements.results.hidden = false; this.elements.results.textContent = `Searching ${provider.label}…`;
    try {
      const resultPage = await searchDataProvider(providerId, query, { endpoint, signal: controller.signal });
      if (requestId !== this.searchRequestId || !this.settings.allowThirdPartyData || providerId !== this.settings.dataProvider || query !== this.elements.name.value.trim() || this.elements.results.hidden) return;
      this.providerResults = resultPage.characters;
      this.providerSearch = { providerId, providerLabel: provider.label, endpoint, query, page: 1, hasNextPage: resultPage.hasNextPage, loading: false };
      this.renderProviderResults();
    } catch (error) {
      if (error?.name === 'AbortError' || requestId !== this.searchRequestId || query !== this.elements.name.value.trim() || this.elements.results.hidden) return;
      this.elements.results.textContent = `${provider.label} is unavailable: ${error.message || 'request failed'}. You can still add this character manually.`;
    } finally {
      if (this.providerAbort === controller) this.providerAbort = null;
    }
  }

  async loadMoreProviderResults() {
    const search = this.providerSearch;
    const results = this.elements.results;
    if (!this.settings.allowThirdPartyData || !search || search.loading || !search.hasNextPage || results.hidden || results.scrollTop + results.clientHeight < results.scrollHeight - 32) return;
    search.loading = true;
    this.renderProviderResults({ preserveScroll: true });
    const controller = new AbortController();
    this.providerAbort = controller;
    try {
      const resultPage = await searchDataProvider(search.providerId, search.query, { page: search.page + 1, endpoint: search.endpoint, signal: controller.signal });
      if (this.providerSearch !== search || !this.settings.allowThirdPartyData || results.hidden) return;
      const currentIds = new Set(this.providerResults.map((result) => result.id));
      this.providerResults.push(...resultPage.characters.filter((result) => !result.id || !currentIds.has(result.id)));
      search.page += 1;
      search.hasNextPage = resultPage.hasNextPage;
    } catch (error) {
      if (this.providerSearch === search && error?.name !== 'AbortError') search.hasNextPage = false;
    } finally {
      if (this.providerAbort === controller) this.providerAbort = null;
      if (this.providerSearch === search) {
        search.loading = false;
        this.renderProviderResults({ preserveScroll: true });
      }
    }
  }

  renderProviderResults({ preserveScroll = false } = {}) {
    const results = this.elements.results;
    const scrollTop = results.scrollTop;
    results.replaceChildren();
    if (!this.providerResults?.length) { this.elements.results.textContent = 'No matching characters found.'; return; }
    this.providerResults.forEach((result, index) => {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.providerIndex = String(index);
      if (result.image) { const image = document.createElement('img'); image.src = result.image; image.alt = ''; button.append(image); }
      const copy = document.createElement('span'); const title = document.createElement('strong'); title.textContent = result.name || 'Unnamed character';
      const source = document.createElement('small'); source.textContent = result.source || `${this.providerSearch?.providerLabel || 'Data provider'} character`;
      copy.append(title, source); button.append(copy); results.append(button);
    });
    const status = document.createElement('p'); status.className = 'api-results-status';
    status.textContent = this.providerSearch?.loading ? 'Loading more characters…' : this.providerSearch?.hasNextPage ? 'Scroll for more suggestions' : 'End of suggestions';
    results.append(status);
    if (preserveScroll) results.scrollTop = scrollTop;
  }

  chooseProviderResult(result) {
    if (!result) return;
    const form = this.elements.form;
    const provider = getDataProvider(this.providerSearch?.providerId || this.settings.dataProvider);
    form.elements.name.value = result.name || '';
    form.elements.source.value = result.source || form.elements.source.value;
    form.elements.image.value = result.image || form.elements.image.value;
    form.dataset.apiId = result.id || ''; form.dataset.apiRetrieved = 'true'; form.dataset.apiProvider = provider?.id || '';
    this.hideProviderResults();
    this.toast(`Character details added from ${provider?.label || 'the selected provider'}. Fill in anything else you know.`);
  }

  hideProviderResults() {
    clearTimeout(this.searchTimer);
    this.providerAbort?.abort();
    this.providerAbort = null;
    this.searchRequestId += 1;
    this.providerSearch = null;
    this.elements.results.hidden = true;
    this.elements.results.replaceChildren();
  }

  saveCharacter(event) {
    event.preventDefault();
    const data = new FormData(this.elements.form);
    const traits = Object.fromEntries(TRAIT_FIELDS.map((field) => [field, String(data.get(field) || '').trim()]));
    this.elements.form.querySelectorAll('[data-appearance-select]').forEach((select) => {
      if (select.value === 'other') traits[select.name] = this.elements.form.querySelector(`[data-other-for="${select.name}"]`).value.trim();
    });
    const existing = this.characters.find((character) => character.id === this.editingId);
    let character;
    try {
      character = createCharacter({
        ...existing,
        id: existing?.id,
        name: data.get('name'), source: data.get('source'), comment: data.get('comment'), traits,
        favorite: data.get('favorite') === 'on', hidden: existing?.hidden,
        api: { retrieved: this.elements.form.dataset.apiRetrieved === 'true', id: this.elements.form.dataset.apiId || null, provider: this.elements.form.dataset.apiProvider || '', image: data.get('image') },
        position: existing?.position,
      });
    } catch (error) {
      this.toast(error.message || 'This character contains an invalid field.', 'error');
      return;
    }
    if (!character.name || !character.source) { this.toast('Name and source are required.', 'error'); return; }
    if (existing) this.characters = this.characters.map((item) => item.id === existing.id ? character : item);
    else this.characters.push(character);
    this.closeDialog(); this.updateGraph(); this.graph.selectNode(character.id); this.persist();
    this.toast(existing ? 'Character updated.' : 'Character added to your graph.');
  }

  renderInspector() {
    const active = this.selection || this.hovered;
    if (!active) {
      this.elements.inspector.innerHTML = `<div class="inspector-placeholder"><span class="placeholder-star">✦</span><strong>Explore your graph</strong><p>Select a node or connection to see what brings them together.</p></div>`;
      return;
    }
    if (active.type === 'edge') { this.renderEdgeInspector(active.edge || active); return; }
    const character = active.character;
    if (!character) return;
    const node = this.graph.nodeMap.get(character.id);
    const connections = this.graph.edges.filter((edge) => edge.sourceId === character.id || edge.targetId === character.id);
    const related = connections.map((edge) => ({ character: edge.sourceId === character.id ? edge.target.character : edge.source.character, edge })).sort((a, b) => b.edge.strength - a.edge.strength);
    const mentions = new Map();
    connections.forEach((edge) => edge.traits.forEach((trait) => mentions.set(trait.label, (mentions.get(trait.label) || 0) + 1)));
    const topTraits = [...mentions.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const profileImage = character.api?.image ? `<img src="${escapeHTML(character.api.image)}" alt="" />` : `<span>${escapeHTML(character.name.slice(0, 1))}</span>`;
    const traits = traitEntries(character).map((trait) => `<span class="trait-chip">${escapeHTML(TRAIT_LABELS[trait.key] || trait.key)}: <b>${escapeHTML(trait.value)}</b></span>`).join('');
    this.elements.inspector.innerHTML = `
      <div class="inspector-profile">
        <div class="inspector-avatar ${character.favorite ? 'is-favorite' : ''}">${profileImage}</div>
        <div><p class="eyebrow">${escapeHTML(character.source)}</p><h2>${escapeHTML(character.name)}</h2><p class="subtle">${node?.degree || 0} visible connection${node?.degree === 1 ? '' : 's'} · ${node?.affinity || 0} affinity point${node?.affinity === 1 ? '' : 's'}</p></div>
      </div>
      ${character.comment ? `<p class="character-comment">“${escapeHTML(character.comment)}”</p>` : ''}
      <section class="inspector-section"><h3>Character traits</h3><div class="trait-list">${traits || '<span class="subtle">No traits added yet.</span>'}</div></section>
      <section class="inspector-section"><h3>Most shared</h3>${topTraits.length ? `<div class="shared-list">${topTraits.map(([trait, count]) => `<span>${escapeHTML(trait)} <b>${count}</b></span>`).join('')}</div>` : '<p class="subtle">Add another character with matching traits to build a connection.</p>'}</section>
      <section class="inspector-section"><h3>Connected characters</h3><div class="connections">${related.length ? related.map(({ character: peer, edge }) => `<button data-select-character="${escapeHTML(peer.id)}"><span>${escapeHTML(peer.name)}</span><b>${edge.strength}</b></button>`).join('') : '<p class="subtle">No visible connections at this filter level.</p>'}</div></section>`;
  }

  renderEdgeInspector(edge) {
    const traits = edge.traits.map((trait) => `<li><span>${escapeHTML(TRAIT_LABELS[trait.key] || trait.key)}</span><b>${escapeHTML(trait.value)}</b></li>`).join('');
    this.elements.inspector.innerHTML = `<div class="edge-inspector"><p class="eyebrow">Shared affinities</p><h2>${escapeHTML(edge.source.character.name)} <span>↔</span> ${escapeHTML(edge.target.character.name)}</h2><div class="edge-strength"><strong>${edge.strength}</strong><span>matching characteristic${edge.strength === 1 ? '' : 's'}</span></div><ul class="edge-traits">${traits}</ul><div class="edge-people"><button data-select-character="${escapeHTML(edge.sourceId)}">View ${escapeHTML(edge.source.character.name)}</button><button data-select-character="${escapeHTML(edge.targetId)}">View ${escapeHTML(edge.target.character.name)}</button></div></div>`;
  }

  openContextMenu(character, x, y) {
    this.contextCharacter = character;
    const menu = this.elements.context; menu.hidden = false; menu.style.display = 'grid';
    $('#context-toggle-hidden').textContent = character.hidden ? 'Unhide character' : 'Hide character';
    menu.style.left = `${Math.min(x, window.innerWidth - menu.offsetWidth - 12)}px`; menu.style.top = `${Math.min(y, window.innerHeight - menu.offsetHeight - 12)}px`;
  }

  closeContextMenu() {
    this.elements.context.hidden = true;
    this.elements.context.style.display = 'none';
    this.contextCharacter = null;
  }

  handleContextAction(event) {
    const action = event.target.dataset.contextAction; const character = this.contextCharacter;
    if (!action || !character) return;
    this.closeContextMenu();
    if (action === 'edit') this.openCharacterDialog(character);
    if (action === 'toggle-hidden') {
      character.hidden = !character.hidden;
      this.updateGraph();
      this.toast(character.hidden ? `${character.name} is hidden from the graph.` : `${character.name} is visible in the graph again.`);
    }
    if (action === 'remove') {
      if (window.confirm(`Remove ${character.name} from this graph?`)) { this.characters = this.characters.filter((item) => item.id !== character.id); this.selection = null; this.updateGraph(); this.toast('Character removed.'); }
    }
  }

  async importData() {
    const file = this.elements.importFile.files?.[0]; if (!file) return;
    try {
      if (file.size > IMPORT_LIMITS.maxBytes) throw new Error(`Import files must be ${IMPORT_LIMITS.maxBytes / (1024 * 1024)} MB or smaller.`);
      const data = parseImportedGraph(await file.text());
      const importedMode = data.settings?.hiddenMode ?? (data.settings?.showHidden ? 'all' : 'visible');
      const localProviderSettings = {
        allowThirdPartyData: this.settings.allowThirdPartyData,
        dataProvider: this.settings.dataProvider,
        customProviderUrl: this.settings.customProviderUrl,
        acceptedProviderTerms: this.settings.acceptedProviderTerms,
      };
      this.characters = data.characters;
      this.settings = { hiddenMode: ['visible', 'all', 'only'].includes(importedMode) ? importedMode : 'visible', autoLayout: data.settings?.autoLayout !== false, ...localProviderSettings };
      this.filters.hiddenMode = this.settings.hiddenMode;
      this.restoreSettings(); this.selection = null; this.updateGraph(); this.toast(`Imported ${this.characters.length} character${this.characters.length === 1 ? '' : 's'}.`);
    } catch (error) { this.toast(error.message || 'This JSON file could not be imported.', 'error'); }
    this.elements.importFile.value = '';
  }

  exportData() {
    const payload = { version: 1, exportedAt: new Date().toISOString(), characters: this.characters, settings: { hiddenMode: this.settings.hiddenMode, autoLayout: this.settings.autoLayout } };
    downloadText(`waifu-graph-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2));
    this.toast('Your graph data was exported.');
  }

  openImageExportNotice() {
    this.elements.imageExportDialog.returnValue = 'cancel';
    this.elements.imageExportDialog.showModal();
  }

  exportFigure() {
    try {
      let imageUrl;
      let portraitsOmitted = false;
      try {
        imageUrl = this.elements.canvas.toDataURL('image/png');
      } catch (error) {
        imageUrl = this.graph.exportDataUrl({ includePortraits: 'safe' });
        portraitsOmitted = true;
      }
      const link = document.createElement('a'); link.download = `waifu-graph-${new Date().toISOString().slice(0, 10)}.png`; link.href = imageUrl; link.click();
      this.toast(portraitsOmitted ? 'Graph image saved. Portraits blocked by their hosts were replaced with initials.' : 'Graph image saved.');
    } catch (error) {
      this.toast('The graph image could not be created. Please try again.', 'error');
    }
  }

  resetGraph() {
    if (!window.confirm('Reset this graph? This removes all characters and restores the default preferences.')) return;
    this.closeContextMenu(); this.hideProviderResults();
    this.characters = [];
    this.settings = { hiddenMode: 'visible', autoLayout: true, allowThirdPartyData: false, dataProvider: DEFAULT_DATA_PROVIDER, customProviderUrl: '', acceptedProviderTerms: [] };
    this.filters = { minStrength: 1, clusterSimilarity: 3, repulsionStrength: 100, edgeApproachStrength: 100, topN: 0, trait: '', favoritesOnly: false, hiddenMode: 'visible' };
    this.selection = null; this.hovered = null;
    this.restoreSettings(); this.graph.clearSelection(); this.updateGraph();
    this.toast('Graph reset. Your canvas is ready for a new constellation.');
  }

  toast(message, kind = 'success') {
    const notice = document.createElement('div'); notice.className = `toast ${kind}`; notice.textContent = message; this.elements.toast.append(notice);
    requestAnimationFrame(() => notice.classList.add('visible'));
    setTimeout(() => { notice.classList.remove('visible'); setTimeout(() => notice.remove(), 220); }, 3200);
  }
}

new WaifuGraphApp();
