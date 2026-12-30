document.addEventListener('DOMContentLoaded', () => {
    let activeTab = 'home';
    let currentActiveError = null;
    let chatSessions = [];
    let activeSessionId = null;
    let requestId;
    let proposalId;
    let pendingUndoReload = false;
    let needsListRefresh = false;

    const vscode = acquireVsCodeApi();
    const savedState = vscode.getState() || {};
    let currentLang = savedState.lang || 'en';

    const homeView = document.getElementById('home-view');
    const errorListView = document.getElementById('error-list-view');
    const detailChatView = document.getElementById('detail-chat-view');
    const sidebarContent = document.getElementById('sidebar-content');
    const detailContainer = document.querySelector('.detail-container');
    const homeContainer = document.querySelector('.home-container');
    const chatSection = document.getElementById('chatSection');
    const homeChatMount = document.getElementById('home-chat-mount');
    const detailChatMount = document.getElementById('detail-chat-mount');
    const aodaSummaryCard = document.getElementById('aodaSummaryCard');

    const homeBtn = document.getElementById('homeBtn');
    const backBtn = document.getElementById('backBtn');
    const maximizeChatBtn = document.getElementById('maximizeChatBtn');
    const scanPageBtn = document.getElementById('scanPageBtn');
    const scanRepoBtn = document.getElementById('scanRepoBtn');
    const langToggleBtn = document.getElementById('langToggleBtn');
    const undoBar = document.getElementById('undoBar');
    const undoLabel = document.getElementById('undoLabel');
    const undoFixBtn = document.getElementById('undoFixBtn');
    const chatHeaderTitle = document.getElementById('chatHeaderTitle');
    const chatHistoryTitle = document.getElementById('chatHistoryTitle');

    const UI_STRINGS = {
        en: {
            home: 'Home',
            scanPage: 'Scan Current Page',
            scanRepo: 'Scan Repository',
            back: '← Back to List',
            fix: 'Fix',
            preview: 'Preview',
            hidePreview: 'Hide Preview',
            copy: 'Copy',
            copied: '✓ Copied!',
            confirmFix: '✓ Confirm Fix',
            viewFix: 'View Fix',
            viewCode: 'View Code',
            applying: 'Applying…',
            undo: '↶ Undo',
            undoing: 'Undoing…',
            fixApplied: 'Fix applied',
            lastFix: (label) => `Last fix: ${label}`,
            fixReverted: 'Fix reverted.',
            fixAll: (n) => n > 1 ? `Fix All (${n})` : 'Fix All',
            currentPageLabel: 'the current page',
            entireRepoLabel: 'the entire repository',
            scanningPage: 'Scanning current page...',
            scanningRepo: 'Scanning repository...',
            rescanningPage: 'Re-scanning current page...',
            rescanningRepo: 'Re-scanning repository...',
            waitingScan: 'Waiting for scan results.',
            noFindings: 'No findings to display in the Agent.',
            noRepoFindings: 'No repository findings to display in the Agent. See Problems for scan diagnostics.',
            originalCode: 'Original Code',
            suggestedFix: 'Copilot suggested fix:',
            generatingFix: 'Generating AI code suggestion...',
            sideBySide: 'Side-by-Side Preview',
            before: 'Before',
            after: 'After',
            file: (name) => `File:`,
            line: (n) => `Line ${n}:`,
            chatTitle: 'AODAgent',
            chatHistory: 'Chat History',
            chatPlaceholder: 'Ask about AODA, WCAG, or an issue...',
            send: 'Send',
            clear: 'Clear',
            agentTyping: 'Agent is typing...',
            noPastChats: 'No past chats yet.',
            generalAoda: 'General AODA',
            labels: { applied: 'Applied', verified: 'Verified', unverified: 'Unverified', rejected: 'Rejected', failed: 'Failed' },
            summaryHtml: `
                <h3>AODA &amp; WCAG 2.0/2.2 Quick Guide</h3>
                <p class="summary-intro">
                    Under Ontario's <strong>Accessibility for Ontarians with Disabilities Act (AODA)</strong>,
                    public websites and web apps must meet <strong>WCAG 2.0 Level AA</strong> (with WCAG 2.2
                    as the modern best-practice standard) based on four core principles—<strong>POUR</strong>:
                </p>
                <ul class="pour-list">
                    <li><strong>Perceivable:</strong> Provide text alternatives (<code>alt</code>) for images, captions, and sufficient colour contrast.</li>
                    <li><strong>Operable:</strong> Ensure all interactive controls work via keyboard navigation with clear focus states.</li>
                    <li><strong>Understandable:</strong> Set page language (<code>lang</code>), pair inputs with <code>&lt;label&gt;</code>, and provide clear error messages.</li>
                    <li><strong>Robust:</strong> Use valid semantic HTML and accessible names (<code>aria-label</code>, <code>title</code>) for buttons, links, and iframes.</li>
                </ul>
                <div class="aoda-sources">
                    <span class="sources-label">Official Resources:</span>
                    <a href="https://www.ontario.ca/page/how-make-websites-accessible" target="_blank" rel="noopener">Ontario AODA Web Guide</a>
                    <a href="https://www.w3.org/WAI/WCAG22/quickref/" target="_blank" rel="noopener">WCAG 2.2 Quick Reference</a>
                    <a href="https://www.w3.org/WAI/standards-guidelines/wcag/" target="_blank" rel="noopener">W3C WAI Overview</a>
                </div>`
        },
        fr: {
            home: 'Accueil',
            scanPage: 'Analyser la page',
            scanRepo: 'Analyser le dépôt',
            back: '← Retour à la liste',
            fix: 'Corriger',
            preview: 'Aperçu',
            hidePreview: 'Masquer l’aperçu',
            copy: 'Copier',
            copied: '✓ Copié !',
            confirmFix: '✓ Confirmer la correction',
            viewFix: 'Voir le rendu',
            viewCode: 'Voir le code',
            applying: 'Application…',
            undo: '↶ Annuler',
            undoing: 'Annulation…',
            fixApplied: 'Correction appliquée',
            lastFix: (label) => `Dernière correction : ${label}`,
            fixReverted: 'Correction annulée.',
            fixAll: (n) => n > 1 ? `Tout corriger (${n})` : 'Tout corriger',
            currentPageLabel: 'la page actuelle',
            entireRepoLabel: 'tout le dépôt',
            scanningPage: 'Analyse de la page en cours...',
            scanningRepo: 'Analyse du dépôt en cours...',
            rescanningPage: 'Nouvelle analyse de la page...',
            rescanningRepo: 'Nouvelle analyse du dépôt...',
            waitingScan: 'En attente des résultats d’analyse.',
            noFindings: 'Aucun problème d’accessibilité à afficher.',
            noRepoFindings: 'Aucun problème trouvé dans le dépôt. Consultez l’onglet Problèmes pour les diagnostics.',
            originalCode: 'Code original :',
            suggestedFix: 'Correction suggérée par Copilot :',
            generatingFix: 'Génération de la suggestion de code par l’IA...',
            sideBySide: 'Aperçu côte à côte',
            before: 'Avant',
            after: 'Après',
            file: (name) => `Fichier :`,
            line: (n) => `Ligne ${n} :`,
            chatTitle: 'AODAgent',
            chatHistory: 'Historique',
            chatPlaceholder: 'Posez une question sur la AODA, les WCAG ou un problème...',
            send: 'Envoyer',
            clear: 'Effacer',
            agentTyping: 'L’agent écrit...',
            noPastChats: 'Aucun historique de conversation.',
            generalAoda: 'AODA général',
            labels: { applied: 'Appliqué', verified: 'Vérifié', unverified: 'Non vérifié', rejected: 'Rejeté', failed: 'Échec' },
            summaryHtml: `
                <h3>Guide rapide AODA et WCAG 2.0/2.2</h3>
                <p class="summary-intro">
                    En vertu de la <strong>Loi sur l’accessibilité pour les personnes handicapées de l’Ontario (AODA)</strong>,
                    les sites et applications Web publics doivent respecter les normes <strong>WCAG 2.0 niveau AA</strong>
                    (avec WCAG 2.2 comme pratique exemplaire) selon quatre principes clés — <strong>POUR</strong> :
                </p>
                <ul class="pour-list">
                    <li><strong>Perceptible :</strong> Fournir des textes de remplacement (<code>alt</code>) pour les images, des sous-titres et un contraste suffisant.</li>
                    <li><strong>Utilisable :</strong> Assurer la navigation complète au clavier avec des indicateurs de focus clairs.</li>
                    <li><strong>Compréhensible :</strong> Définir la langue de la page (<code>lang</code>), associer chaque champ à un <code>&lt;label&gt;</code> et afficher des messages d’erreur clairs.</li>
                    <li><strong>Robuste :</strong> Utiliser du HTML sémantique valide et des noms accessibles (<code>aria-label</code>, <code>title</code>) pour les boutons, liens et cadres intégrés.</li>
                </ul>
                <div class="aoda-sources">
                    <span class="sources-label">Ressources officielles :</span>
                    <a href="https://www.ontario.ca/fr/page/comment-rendre-les-sites-web-accessibles" target="_blank" rel="noopener">Guide Web AODA de l’Ontario</a>
                    <a href="https://www.w3.org/WAI/WCAG22/quickref/" target="_blank" rel="noopener">Référence rapide WCAG 2.2</a>
                    <a href="https://www.w3.org/WAI/standards-guidelines/wcag/" target="_blank" rel="noopener">Aperçu W3C WAI</a>
                </div>`
        }
    };

    const RULE_FR = {
        'image-text-alternative': {
            category: 'Images',
            title: 'Texte alternatif de l’image',
            message: 'Les images doivent posséder un texte alternatif approprié afin que les utilisateurs de lecteurs d’écran puissent comprendre leur contenu ou leur fonction.'
        },
        'form-control-name': {
            category: 'Formulaires',
            title: 'Nom accessible du contrôle de formulaire',
            message: 'Les contrôles de formulaire doivent posséder un nom accessible afin que les technologies d’assistance puissent identifier leur fonction.'
        },
        'button-name': {
            category: 'Contrôles',
            title: 'Nom accessible du bouton',
            message: 'Les boutons doivent posséder un nom accessible qui communique leur fonction aux utilisateurs de technologies d’assistance.'
        },
        'link-name': {
            category: 'Navigation',
            title: 'Nom accessible du lien',
            message: 'Les liens doivent posséder un nom accessible afin que les technologies d’assistance puissent identifier leur destination.'
        },
        'document-language': {
            category: 'Langue',
            title: 'Langue du document',
            message: 'Les pages Web doivent déclarer leur langue par défaut (attribut lang sur <html>) afin que les technologies d’assistance prononcent le contenu correctement.'
        },
        'iframe-name': {
            category: 'Contenu intégré',
            title: 'Nom accessible de l’iframe',
            message: 'Les cadres intégrés (<iframe>) doivent posséder un nom accessible (attribut title) identifiant leur contenu ou leur fonction.'
        },
        'inline-text-contrast': {
            category: 'Contraste',
            title: 'Contraste du texte en ligne',
            message: 'Le contraste entre la couleur du texte et l’arrière-plan est insuffisant selon WCAG 1.4.3 (niveau AA : 4,5:1 pour le texte normal, 3:1 pour le grand texte).'
        },
        'document-title': {
            category: 'Structure',
            title: 'Titre du document',
            message: 'Les pages Web doivent contenir un élément <title> non vide décrivant le sujet ou l’objectif de la page.'
        },
        'heading-order': {
            category: 'Structure',
            title: 'Ordre hiérarchique des titres',
            message: 'Les niveaux de titre doivent suivre un ordre séquentiel sans sauter de niveau (ex. passer de <h1> à <h3>).'
        },
        'empty-heading': {
            category: 'Structure',
            title: 'Titre vide',
            message: 'Les titres doivent contenir un texte lisible afin que les technologies d’assistance puissent identifier la section.'
        },
        'landmark-main': {
            category: 'Navigation',
            title: 'Région principale (<main>) manquante',
            message: 'Les pages doivent inclure une balise <main> (ou role="main") pour permettre d’accéder directement au contenu principal.'
        },
        'clickable-non-interactive': {
            category: 'Clavier',
            title: 'Élément cliquable inaccessible au clavier',
            message: 'Les éléments non interactifs (<div>, <span>) avec un gestionnaire de clic doivent être remplacés par <button> ou recevoir tabindex="0" et un rôle ARIA.'
        },
        'tabindex-positive': {
            category: 'Clavier',
            title: 'Valeur tabindex positive',
            message: 'Un tabindex supérieur à 0 perturbe l’ordre naturel de navigation au clavier.'
        },
        'duplicate-id': {
            category: 'Structure',
            title: 'Identifiant (id) en double',
            message: 'Chaque attribut id doit être unique dans le document afin de ne pas briser les associations <label> et ARIA.'
        },
        'table-headers': {
            category: 'Tableaux',
            title: 'Tableau de données sans en-têtes',
            message: 'Les tableaux de données doivent utiliser des cellules <th> (avec scope) pour associer les données à leurs en-têtes.'
        },
        'aria-hidden-focusable': {
            category: 'Clavier',
            title: 'Élément focalisable masqué aux lecteurs d’écran',
            message: 'Un élément portant aria-hidden="true" ne doit pas être focalisable au clavier.'
        },
        'media-captions': {
            category: 'Médias',
            title: 'Vidéo sans piste de sous-titres',
            message: 'Les éléments <video> doivent inclure une balise <track kind="captions"> pour les utilisateurs sourds ou malentendants.'
        },
        'meta-viewport-zoom': {
            category: 'Contraste',
            title: 'Le viewport bloque le zoom du texte',
            message: 'Évitez user-scalable=no ou maximum-scale < 2 dans <meta name="viewport"> afin de permettre l’agrandissement du texte jusqu’à 200 %.'
        }
    };

    function t(key, ...args) {
        const val = UI_STRINGS[currentLang]?.[key] ?? UI_STRINGS.en[key];
        return typeof val === 'function' ? val(...args) : val;
    }

    function getIssueText(issue) {
        if (currentLang === 'fr' && RULE_FR[issue.ruleId]) {
            return RULE_FR[issue.ruleId];
        }
        return {
            category: issue.category,
            title: issue.title,
            message: issue.message
        };
    }

    function updateUndoBar(canUndo, label) {
        if (!undoBar || !undoBar.classList) return;
        if (canUndo) {
            undoBar.classList.remove('hidden');
        } else {
            undoBar.classList.add('hidden');
        }
        if (canUndo && undoLabel) {
            undoLabel.textContent = label ? t('lastFix', label) : t('fixApplied');
        }
    }

    function reloadActiveErrorAfterUndo(issues) {
        if (!pendingUndoReload || !currentActiveError || !Array.isArray(issues)) return;
        pendingUndoReload = false;

        const updated = issues.find(ctx =>
            ctx?.issue &&
            ctx.issue.fileUri === currentActiveError.issue.fileUri &&
            ctx.issue.ruleId === currentActiveError.issue.ruleId &&
            ctx.issue.range.startLine === currentActiveError.issue.range.startLine
        );
        if (updated) {
            loadErrorDetails(updated);
        }
    }

    undoFixBtn.addEventListener('click', () => {
        undoFixBtn.disabled = true;
        undoFixBtn.textContent = t('undoing');
        vscode.postMessage({ command: 'undoLastFix' });
    });

    function setActiveTab(tab) {
        activeTab = tab;
        homeBtn.classList.toggle('primary', tab === 'home');
        scanPageBtn.classList.toggle('primary', tab === 'page');
        scanRepoBtn.classList.toggle('primary', tab === 'repo');
    }

    function showHomeView() {
        setActiveTab('home');
        currentActiveError = null;
        pendingUndoReload = false;
        homeContainer.classList.remove('chat-maximized');
        detailContainer.classList.remove('chat-maximized');
        maximizeChatBtn.textContent = '⛶';
        maximizeChatBtn.setAttribute('aria-label', 'Maximize chat');
        maximizeChatBtn.title = 'Maximize chat';

        homeChatMount.appendChild(chatSection);
        errorListView.classList.remove('active');
        detailChatView.classList.remove('active');
        homeView.classList.add('active');
        syncChatToCurrentError();
    }

    homeBtn.addEventListener('click', showHomeView);

    scanPageBtn.addEventListener('click', () => {
        setActiveTab('page');
        homeView.classList.remove('active');
        detailChatView.classList.remove('active');
        errorListView.classList.add('active');
        sidebarContent.innerHTML = `<p style="padding: 15px;"><em>${escapeHTML(t('scanningPage'))}</em></p>`;
        vscode.postMessage({ command: 'scanCurrentPage' });
    });

    scanRepoBtn.addEventListener('click', () => {
        setActiveTab('repo');
        homeView.classList.remove('active');
        detailChatView.classList.remove('active');
        errorListView.classList.add('active');
        sidebarContent.innerHTML = `<p style="padding: 15px;"><em>${escapeHTML(t('scanningRepo'))}</em></p>`;
        vscode.postMessage({ command: 'scanRepository' });
    });

    // 1. LISTEN FOR LIVE VS CODE DATA
    window.addEventListener('message', event => {
        const message = event.data;
        if (message.type === 'SCAN_RESULTS') {
            if (pendingUndoReload) {
                reloadActiveErrorAfterUndo(message.payload);
            }
            if (activeTab !== 'page') return;
            populateSidebar(message.payload);
            if (message.status === 'partial') {
                const notice = document.createElement('p');
                notice.setAttribute('role', 'status');
                notice.textContent = 'Partial scan. ' + (message.reason || 'Coverage is incomplete.');
                sidebarContent.prepend(notice);
            } else if (message.status && message.status !== 'analyzed') {
                sidebarContent.textContent = message.status === 'pending'
                    ? t('waitingScan')
                    : 'Scan ' + message.status + '. ' + (message.reason || '');
            }
        }
        else if (message.type === 'CHAT_HISTORY_LOADED') {
            chatSessions = Array.isArray(message.payload) ? message.payload : [];
            syncChatToCurrentError();
        }
        else if (message.type === 'CHAT_RESPONSE') {
            const typingIndicator = document.getElementById(message.typingId);
            if (typingIndicator) {
                typingIndicator.remove();
            }
            const formattedReply = formatBotMessage(message.payload);
            appendMessage(formattedReply, false);
            saveMessageToActiveSession(formattedReply, false);
        }
        else if (message.type === 'FIX_RESPONSE') {
            if (requestId !== message.requestId || currentActiveError?.issue.id !== message.issueId) return;
            if (message.status === 'ready') {
                proposalId = message.proposalId;
                document.querySelector('.original-code').textContent = message.originalText;
                renderSuggestedFix(
                    message.replacementText,
                    proposalId,
                    message.beforeFileText,
                    message.afterFileText,
                    message.changedRange
                );
            } else {
                document.querySelector('.code-diff-viewer').textContent = message.message;
            }
        }
        else if (message.type === 'BATCH_FIX_STATUS') {
            sidebarContent.innerHTML = `<p style="padding: 15px;"><em>${escapeHTML(message.message)}</em></p>`;
        }
        else if (message.type === 'BATCH_FIX_RESULT') {
            if (typeof message.canUndo === 'boolean') {
                updateUndoBar(message.canUndo, message.undoLabel);
            }
            if (message.status === 'done') {
                if (activeTab === 'page') {
                    sidebarContent.innerHTML = `<p style="padding: 15px;"><em>${escapeHTML(t('rescanningPage'))}</em></p>`;
                    vscode.postMessage({ command: 'scanCurrentPage' });
                } else if (activeTab === 'repo') {
                    sidebarContent.innerHTML = `<p style="padding: 15px;"><em>${escapeHTML(t('rescanningRepo'))}</em></p>`;
                    vscode.postMessage({ command: 'scanRepository' });
                }
            }
        }
        else if (message.type === 'UNDO_RESULT') {
            undoFixBtn.disabled = false;
            undoFixBtn.textContent = t('undo');
            updateUndoBar(Boolean(message.canUndo), message.undoLabel);

            if (message.success) {
                proposalId = undefined;

                const button = document.getElementById('applyFixBtn');
                const confirmBtn = document.getElementById('confirmPreviewFixBtn');
                if (button) {
                    button.disabled = false;
                    button.textContent = t('fix');
                }
                if (confirmBtn) {
                    confirmBtn.disabled = false;
                    confirmBtn.textContent = t('confirmFix');
                }

                const statusEl = document.querySelector('.fix-status');
                if (statusEl) statusEl.textContent = t('fixReverted');

                if (currentActiveError && detailChatView.classList.contains('active')) {
                    pendingUndoReload = true;
                }

                if (activeTab === 'repo') {
                    vscode.postMessage({ command: 'scanRepository' });
                } else {
                    vscode.postMessage({ command: 'scanCurrentPage' });
                }
            }
        }
        else if (message.type === 'SELECT_ISSUE') {
            if (message.payload) {
                loadErrorDetails(message.payload);
            }
        }
        else if (message.type === 'FIX_RESULT' && proposalId && proposalId === message.proposalId) {
            if (message.status === 'applied' || message.status === 'verified' || message.status === 'unverified') {
                needsListRefresh = true;
            }
            const button = document.getElementById('applyFixBtn');
            const confirmBtn = document.getElementById('confirmPreviewFixBtn');
            const labels = t('labels');
            if (button) {
                button.disabled = true;
                button.textContent = labels[message.status] || message.status;
            }
            if (confirmBtn) {
                confirmBtn.disabled = true;
                confirmBtn.textContent = `✓ ${labels[message.status] || message.status}`;
            }
            const statusEl = document.querySelector('.fix-status');
            if (statusEl) statusEl.textContent = message.message;
            if (typeof message.canUndo === 'boolean') {
                updateUndoBar(message.canUndo, message.undoLabel);
            }
        }
        else if (message.type === 'REPO_SCAN_RESULTS') {
            if (message.message) {
                sidebarContent.innerHTML = `<p style="padding: 15px;">${escapeHTML(message.message)}</p>`;
            } else {
                populateRepoSidebar(message.payload);
                reloadActiveErrorAfterUndo(message.payload);
            }
        }
        else if (message.type === 'TOGGLE_LANGUAGE') {
            currentLang = currentLang === 'en' ? 'fr' : 'en';
            applyLanguage(true);
        }
    });

    // 2. DYNAMIC SIDEBAR GENERATION
    function createBadgeButton(issueIds, label, showCount = true) {
        const group = document.createElement('span');
        group.className = 'fix-group';

        const count = document.createElement('span');
        count.className = 'issue-count';
        count.textContent = issueIds.length;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'error-badge badge-btn';
        btn.textContent = t('fix');
        btn.title = currentLang === 'fr'
            ? `Cliquer pour corriger ${issueIds.length} problème(s) dans ${label}`
            : `Click to auto-fix ${issueIds.length} issue(s) in ${label}`;
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            vscode.postMessage({ command: 'batchFix', issueIds, label });
        });

        if (showCount && issueIds.length > 1) group.append(count);
        group.append(btn);
        return group;
    }

    function populateSidebar(liveScanResults) {
        sidebarContent.innerHTML = '';
        const categories = {};

        if (!liveScanResults || liveScanResults.length === 0) {
            sidebarContent.textContent = t('noFindings');
            return;
        }

        const allIssueIds = liveScanResults.filter(ctx => ctx?.issue).map(ctx => ctx.issue.id);

        const pageToolbar = document.createElement('div');
        pageToolbar.className = 'repo-toolbar';
        const fixAllBtn = document.createElement('button');
        fixAllBtn.type = 'button';
        fixAllBtn.className = 'fix-all-btn';
        fixAllBtn.textContent = t('fixAll', allIssueIds.length);
        fixAllBtn.addEventListener('click', () => {
            vscode.postMessage({
                command: 'batchFix',
                issueIds: allIssueIds,
                label: t('currentPageLabel')
            });
        });
        pageToolbar.appendChild(fixAllBtn);
        sidebarContent.appendChild(pageToolbar);

        liveScanResults.forEach(context => {
            if (!context?.issue) return;
            const cat = getIssueText(context.issue).category;
            if (!categories[cat]) categories[cat] = [];
            categories[cat].push(context);
        });

        for (const [category, contexts] of Object.entries(categories)) {
            const catIssueIds = contexts.map(ctx => ctx.issue.id);
            const details = document.createElement('details');
            details.className = 'aoda-accordion';
            details.open = true;

            const summary = document.createElement('summary');
            summary.className = 'repo-summary-row';
            const catLabel = document.createElement('span');
            catLabel.textContent = category;
            summary.appendChild(catLabel);
            summary.appendChild(createBadgeButton(catIssueIds, category));
            details.appendChild(summary);

            const ul = document.createElement('ul');
            ul.className = 'error-list';
            const issuesByTitle = {};
            contexts.forEach(ctx => {
                const title = getIssueText(ctx.issue).title;
                if (!issuesByTitle[title]) issuesByTitle[title] = [];
                issuesByTitle[title].push(ctx);
            });

            for (const [title, titleContexts] of Object.entries(issuesByTitle)) {
                const titleIssueIds = titleContexts.map(ctx => ctx.issue.id);
                const li = document.createElement('li');
                li.className = 'error-item';
                const titleHeader = document.createElement('div');
                titleHeader.className = 'error-title-header';

                const titleLabel = document.createElement('span');
                titleLabel.className = 'error-title-label';
                titleLabel.textContent = title;

                titleHeader.appendChild(titleLabel);
                titleHeader.appendChild(createBadgeButton(titleIssueIds, title));
                li.appendChild(titleHeader);

                const issueList = document.createElement('ul');
                issueList.className = 'repo-issue-list';

                titleContexts.forEach(context => {
                    const issueItem = document.createElement('li');
                    issueItem.className = 'repo-issue-item';

                    const cleanCode = (context.originalText || '').trim().replace(/\s+/g, ' ');
                    const words = cleanCode.split(' ');
                    const snippet = words.length > 7
                        ? words.slice(0, 7).join(' ') + '...'
                        : cleanCode;

                    const lineLabel = document.createElement('span');
                    lineLabel.className = 'repo-line-num';
                    lineLabel.textContent = t('line', context.issue.range.startLine + 1);

                    const codeLink = document.createElement('span');
                    codeLink.className = 'error-code-link';
                    codeLink.textContent = snippet || title;

                    issueItem.append(lineLabel, codeLink);
                    issueItem.addEventListener('click', () => loadErrorDetails(context));
                    issueList.appendChild(issueItem);
                });

                li.appendChild(issueList);

                ul.appendChild(li);
            }

            details.appendChild(ul);
            sidebarContent.appendChild(details);
        }
    }

    function populateRepoSidebar(repoScanResults) {
        sidebarContent.innerHTML = '';

        if (!repoScanResults || repoScanResults.length === 0) {
            sidebarContent.textContent = t('noRepoFindings');
            return;
        }

        const allIssueIds = repoScanResults.filter(ctx => ctx.issue).map(ctx => ctx.issue.id);

        const repoToolbar = document.createElement('div');
        repoToolbar.className = 'repo-toolbar';
        const fixAllBtn = document.createElement('button');
        fixAllBtn.type = 'button';
        fixAllBtn.className = 'fix-all-btn';
        fixAllBtn.textContent = t('fixAll', allIssueIds.length);
        fixAllBtn.addEventListener('click', () => {
            vscode.postMessage({
                command: 'batchFix',
                issueIds: allIssueIds,
                label: t('entireRepoLabel')
            });
        });
        repoToolbar.appendChild(fixAllBtn);
        sidebarContent.appendChild(repoToolbar);

        const tree = {};
        repoScanResults.forEach(ctx => {
            if (!ctx.issue) return;
            const cat = getIssueText(ctx.issue).category || 'Other';
            const folder = ctx.folderPath || 'Workspace';
            const file = ctx.fileName || 'Unknown File';

            if (!tree[cat]) tree[cat] = {};
            if (!tree[cat][folder]) tree[cat][folder] = {};
            if (!tree[cat][folder][file]) tree[cat][folder][file] = [];
            tree[cat][folder][file].push(ctx);
        });

        for (const [category, folders] of Object.entries(tree)) {
            const catIssueIds = Object.values(folders).flatMap(files =>
                Object.values(files).flatMap(list => list.map(ctx => ctx.issue.id))
            );

            const catDetails = document.createElement('details');
            catDetails.className = 'aoda-accordion';
            catDetails.open = true;

            const catSummary = document.createElement('summary');
            catSummary.className = 'repo-summary-row';
            const catLabel = document.createElement('span');
            catLabel.textContent = category;
            catSummary.appendChild(catLabel);
            catSummary.appendChild(createBadgeButton(catIssueIds, category));
            catDetails.appendChild(catSummary);

            for (const [folderName, files] of Object.entries(folders)) {
                const folderIssueIds = Object.values(files).flatMap(list =>
                    list.map(ctx => ctx.issue.id)
                );

                const folderDetails = document.createElement('details');
                folderDetails.className = 'repo-folder-accordion';
                folderDetails.open = true;
                const folderSummary = document.createElement('summary');
                folderSummary.className = 'repo-folder-summary';
                const folderLabel = document.createElement('span');
                folderLabel.textContent = folderName;
                folderSummary.appendChild(folderLabel);
                folderSummary.appendChild(createBadgeButton(folderIssueIds, `${folderName} (${category})`));
                folderDetails.appendChild(folderSummary);

                const fileList = document.createElement('div');
                fileList.className = 'repo-file-list';

                for (const [fileName, fileContexts] of Object.entries(files)) {
                    const fileIssueIds = fileContexts.map(ctx => ctx.issue.id);

                    const fileDetails = document.createElement('details');
                    fileDetails.className = 'repo-file-accordion';
                    fileDetails.open = true;

                    const fileSummary = document.createElement('summary');
                    fileSummary.className = 'repo-file-summary';
                    const fileContainer = document.createElement('span');

                    const prefix = document.createElement('span');
                    prefix.className = 'repo-line-num';
                    prefix.textContent = t('file');

                    const fileLabel = document.createElement('span');
                    fileLabel.className = 'repo-file-link';
                    fileLabel.textContent = fileName;

                    fileContainer.append(prefix, ' ', fileLabel);
                    fileSummary.appendChild(fileContainer);
                    fileSummary.appendChild(createBadgeButton(fileIssueIds, fileName, false));
                    fileDetails.appendChild(fileSummary);

                    const issueList = document.createElement('ul');
                    issueList.className = 'repo-issue-list';

                    fileContexts.forEach(ctx => {
                        const li = document.createElement('li');
                        li.className = 'repo-issue-item';

                        const lineNum = ctx.issue.range.startLine + 1;
                        const cleanCode = (ctx.originalText || '').trim().replace(/\s+/g, ' ');
                        const words = cleanCode.split(' ');
                        const snippet = words.length > 7
                            ? words.slice(0, 7).join(' ') + '...'
                            : cleanCode;

                        const lineBadge = document.createElement('span');
                        lineBadge.className = 'repo-line-num';
                        lineBadge.textContent = t('line', lineNum);

                        const codeLink = document.createElement('span');
                        codeLink.className = 'error-code-link';
                        codeLink.textContent = snippet || getIssueText(ctx.issue).title;

                        li.appendChild(lineBadge);
                        li.appendChild(codeLink);
                        li.addEventListener('click', () => loadErrorDetails(ctx));

                        issueList.appendChild(li);
                    });

                    fileDetails.appendChild(issueList);
                    fileList.appendChild(fileDetails);
                }
                folderDetails.appendChild(fileList);
                catDetails.appendChild(folderDetails);
            }
            sidebarContent.appendChild(catDetails);
        }
    }

    // 3. NAVIGATION & DETAILS
    function loadErrorDetails(context) {
        currentActiveError = context;
        requestId = crypto.randomUUID();
        proposalId = undefined;
        syncChatToCurrentError();

        homeView.classList.remove('active');
        errorListView.classList.remove('active');
        detailChatView.classList.add('active');
        detailChatMount.appendChild(chatSection);
        detailContainer.classList.remove('chat-maximized');
        maximizeChatBtn.textContent = '⛶';
        maximizeChatBtn.setAttribute('aria-label', 'Maximize Chat');
        maximizeChatBtn.title = 'Maximize Chat';

        const issueText = getIssueText(context.issue);
        const errorDesc = document.querySelector('.error-description');
        const displayPath = context.folderPath && context.fileName ? `${context.folderPath}/${context.fileName}` : context.issue.fileUri;
        errorDesc.innerHTML = `
            <strong>${escapeHTML(issueText.title)}</strong>
            <p>${escapeHTML(issueText.message)}</p>
            <div class="code-header">
                <strong>${escapeHTML(t('originalCode'))}</strong>
            </div>
            <p>${activeTab === 'page' ? '' : `${escapeHTML(displayPath)} · `}${escapeHTML(t('line', context.issue.range.startLine + 1))}</p>
            <div class="code-block original-code clickable-code" role="button" tabindex="0" title="${escapeHTML(currentLang === 'fr' ? 'Cliquer pour ouvrir dans l’éditeur' : 'Click to jump to line in editor')}">${escapeHTML(context.originalText)}</div>
        `;
        const originalCodeBlock = errorDesc.querySelector?.('.original-code');
        const jumpToCode = () => {
            vscode.postMessage({
                command: 'navigateToCode',
                fileUri: context.issue.fileUri,
                range: context.issue.range
            });
        };
        originalCodeBlock?.addEventListener('click', jumpToCode);
        originalCodeBlock?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                jumpToCode();
            }
        });

        const codeDiff = document.querySelector('.code-diff-viewer');
        codeDiff.innerHTML = `<em>${escapeHTML(t('generatingFix'))}</em>`;

        vscode.postMessage({
            command: 'generateFix',
            issueId: context.issue.id,
            documentVersion: context.documentVersion,
            requestId
        });
    }

    function renderSuggestedFix(replacementText, reviewedId, beforeFileText, afterFileText, changedRange) {
        const codeDiff = document.querySelector('.code-diff-viewer');
        const originalText = document.querySelector('.original-code')?.textContent || currentActiveError?.originalText || '';

        const leftSource = typeof beforeFileText === 'string' ? beforeFileText : originalText;
        const rightSource = typeof afterFileText === 'string' ? afterFileText : replacementText;

        const startLine = changedRange ? changedRange.startLine : 0;
        const endLine = changedRange ? changedRange.endLine : leftSource.split(/\r?\n/).length - 1;
        const newEndLine = changedRange ? changedRange.newEndLine : rightSource.split(/\r?\n/).length - 1;

        function buildDiffLines(sourceText, hlStart, hlEnd, hlClass) {
            return sourceText.split(/\r?\n/).map((line, idx) => {
                const isChanged = idx >= hlStart && idx <= hlEnd;
                const rowClass = isChanged ? `diff-line ${hlClass}` : 'diff-line';
                const marker = isChanged ? (hlClass === 'diff-removed' ? '-' : '+') : ' ';
                return `<div class="${rowClass}" data-line="${idx}">` +
                    `<span class="diff-line-num">${idx + 1}</span>` +
                    `<span class="diff-line-marker">${marker}</span>` +
                    `<span class="diff-line-text">${escapeHTML(line) || '&nbsp;'}</span>` +
                    `</div>`;
            }).join('');
        }

        function buildVisualPreviewDoc(sourceText, hlStart, hlEnd) {
            const styleBlocks = (sourceText.match(/<style[\s\S]*?<\/style>/gi) || []).join('\n');
            const lines = sourceText.split(/\r?\n/);
            const snippet = lines.slice(hlStart, hlEnd + 1).join('\n')
                .replace(/<script[\s\S]*?<\/script>/gi, '');

            return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<style>
  body { margin: 0; padding: 14px; font-family: system-ui, -apple-system, sans-serif; background: #ffffff; color: #111111; }
  img { max-width: 100%; height: auto; }
</style>
${styleBlocks}
</head>
<body>${snippet}</body>
</html>`;
        }

        const leftLines = buildDiffLines(leftSource, startLine, endLine, 'diff-removed');
        const rightLines = buildDiffLines(rightSource, startLine, newEndLine, 'diff-added');

        codeDiff.innerHTML = `
            <div class="code-header">
                <strong>${escapeHTML(t('suggestedFix'))}</strong>
                <div class="code-actions">
                    <button id="applyFixBtn" class="copy-btn generate-btn" title="${escapeHTML(t('fix'))}">
                        ${escapeHTML(t('fix'))}
                    </button>
                    <button id="previewFixBtn" class="copy-btn" title="${escapeHTML(t('preview'))}">
                        ${escapeHTML(t('preview'))}
                    </button>
                    <button id="copyFixBtn" class="copy-btn" title="${escapeHTML(t('copy'))}">
                        <svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 4l1-1h5.414L14 6.586V14l-1 1H5l-1-1V4zm9 3l-3-3H5v10h8V7z"/><path d="M3 1L2 2v10h1V2h6.414l-1-1H3z"/></svg>
                        ${escapeHTML(t('copy'))}
                    </button>
                </div>
            </div>
            <div class="code-block suggestion-block">${escapeHTML(replacementText)}</div>

            <div id="diffPreviewArea" class="diff-preview-area hidden">
                <div class="diff-preview-header">
                    <span>${escapeHTML(t('sideBySide'))}</span>
                    <div class="diff-preview-actions">
                        <button id="visualPreviewBtn" class="copy-btn" title="${escapeHTML(t('viewFix'))}">
                            ${escapeHTML(t('viewFix'))}
                        </button>
                        <button id="confirmPreviewFixBtn" class="diff-confirm-btn" title="${escapeHTML(t('confirmFix'))}">
                            ${escapeHTML(t('confirmFix'))}
                        </button>
                        <button id="maximizePreviewBtn" class="chat-icon-btn" aria-label="Maximize preview" title="Maximize preview">
                            ⛶
                        </button>
                    </div>
                </div>
                <div id="codeDiffGrid" class="diff-grid">
                    <div id="diffPaneLeft" class="diff-pane">
                        <div class="diff-pane-title">${escapeHTML(t('before'))}</div>
                        <div class="diff-code">${leftLines}</div>
                    </div>
                    <div id="diffPaneRight" class="diff-pane">
                        <div class="diff-pane-title">${escapeHTML(t('after'))}</div>
                        <div class="diff-code">${rightLines}</div>
                    </div>
                </div>
                <div id="visualPreviewGrid" class="diff-grid visual-preview-grid hidden">
                    <div class="diff-pane">
                        <div class="diff-pane-title">${escapeHTML(t('before'))}</div>
                        <iframe id="visualFrameLeft" class="visual-preview-frame" sandbox="" title="${escapeHTML(t('before'))}"></iframe>
                    </div>
                    <div class="diff-pane">
                        <div class="diff-pane-title">${escapeHTML(t('after'))}</div>
                        <iframe id="visualFrameRight" class="visual-preview-frame" sandbox="" title="${escapeHTML(t('after'))}"></iframe>
                    </div>
                </div>
            </div>

            <div class="fix-status" role="status"></div>
        `;

        const applyBtn = document.getElementById('applyFixBtn');
        const confirmBtn = document.getElementById('confirmPreviewFixBtn');
        const previewBtn = document.getElementById('previewFixBtn');
        const visualPreviewBtn = document.getElementById('visualPreviewBtn');
        const previewArea = document.getElementById('diffPreviewArea');
        const codeDiffGrid = document.getElementById('codeDiffGrid');
        const visualPreviewGrid = document.getElementById('visualPreviewGrid');
        const visualFrameLeft = document.getElementById('visualFrameLeft');
        const visualFrameRight = document.getElementById('visualFrameRight');
        const maximizePreviewBtn = document.getElementById('maximizePreviewBtn');
        const leftPane = document.getElementById('diffPaneLeft');
        const rightPane = document.getElementById('diffPaneRight');

        visualFrameLeft.srcdoc = buildVisualPreviewDoc(leftSource, startLine, endLine);
        visualFrameRight.srcdoc = buildVisualPreviewDoc(rightSource, startLine, newEndLine);

        function scrollToChangedLine() {
            requestAnimationFrame(() => {
                const targetLeft = leftPane.querySelector(`.diff-line[data-line="${startLine}"]`);
                if (targetLeft) {
                    const top = Math.max(0, targetLeft.offsetTop - leftPane.clientHeight / 2);
                    leftPane.scrollTop = top;
                    rightPane.scrollTop = top;
                }
            });
        }

        let syncingScroll = false;
        leftPane.addEventListener('scroll', () => {
            if (syncingScroll) return;
            syncingScroll = true;
            rightPane.scrollTop = leftPane.scrollTop;
            syncingScroll = false;
        });
        rightPane.addEventListener('scroll', () => {
            if (syncingScroll) return;
            syncingScroll = true;
            leftPane.scrollTop = rightPane.scrollTop;
            syncingScroll = false;
        });

        function triggerApplyFix() {
            if (applyBtn.disabled || proposalId !== reviewedId) return;
            applyBtn.disabled = true;
            applyBtn.textContent = t('applying');
            if (confirmBtn) {
                confirmBtn.disabled = true;
                confirmBtn.textContent = t('applying');
            }
            vscode.postMessage({ command: 'applyFix', proposalId: reviewedId });
        }

        applyBtn.addEventListener('click', triggerApplyFix);
        confirmBtn.addEventListener('click', triggerApplyFix);

        previewBtn.addEventListener('click', () => {
            const isHidden = previewArea.classList.toggle('hidden');
            previewBtn.textContent = isHidden ? t('preview') : t('hidePreview');
            if (!isHidden && !codeDiffGrid.classList.contains('hidden')) {
                scrollToChangedLine();
            }
        });

        visualPreviewBtn.addEventListener('click', () => {
            const showingVisual = visualPreviewGrid.classList.toggle('hidden') === false;
            codeDiffGrid.classList.toggle('hidden', showingVisual);
            visualPreviewBtn.textContent = showingVisual ? t('viewCode') : t('viewFix');
            visualPreviewBtn.title = showingVisual ? t('viewCode') : t('viewFix');
            if (!showingVisual) {
                scrollToChangedLine();
            }
        });

        maximizePreviewBtn.addEventListener('click', () => {
            const isMax = previewArea.classList.toggle('maximized');
            maximizePreviewBtn.textContent = isMax ? '🗗' : '⛶';
            const label = isMax ? 'Minimize preview' : 'Maximize preview';
            maximizePreviewBtn.setAttribute('aria-label', label);
            maximizePreviewBtn.title = label;
            if (!codeDiffGrid.classList.contains('hidden')) {
                scrollToChangedLine();
            }
        });

        const copyBtn = document.getElementById('copyFixBtn');
        copyBtn.addEventListener('click', () => {
            navigator.clipboard.writeText(replacementText).then(() => {
                const originalIcon = copyBtn.innerHTML;
                copyBtn.innerHTML = t('copied');
                copyBtn.style.color = 'var(--success-green)';
                copyBtn.style.borderColor = 'var(--success-green)';

                setTimeout(() => {
                    copyBtn.innerHTML = originalIcon;
                    copyBtn.style.color = '';
                    copyBtn.style.borderColor = '';
                }, 2000);
            });
        });
    }

    backBtn.addEventListener('click', () => {
        requestId = undefined;
        proposalId = undefined;
        currentActiveError = null;
        pendingUndoReload = false;
        vscode.postMessage({ command: 'dismissFix' });
        detailChatView.classList.remove('active');
        errorListView.classList.add('active');

        if (needsListRefresh) {
            needsListRefresh = false;
            if (activeTab === 'repo') {
                sidebarContent.innerHTML = `<p style="padding: 15px;"><em>${escapeHTML(t('rescanningRepo'))}</em></p>`;
                vscode.postMessage({ command: 'scanRepository' });
            } else if (activeTab === 'page') {
                sidebarContent.innerHTML = `<p style="padding: 15px;"><em>${escapeHTML(t('rescanningPage'))}</em></p>`;
                vscode.postMessage({ command: 'scanCurrentPage' });
            }
        }
    });

    maximizeChatBtn.addEventListener('click', () => {
        const activeContainer = homeView.classList.contains('active') ? homeContainer : detailContainer;
        const isMaximized = activeContainer.classList.toggle('chat-maximized');
        maximizeChatBtn.textContent = isMaximized ? '🗗' : '⛶';
        const label = isMaximized ? 'Minimize chat' : 'Maximize chat';
        maximizeChatBtn.setAttribute('aria-label', label);
        maximizeChatBtn.title = label;
    });

    // 4. INTERACTIVE CHATBOT LOGIC
    const chatInput = document.getElementById('chatInput');
    const sendMsgBtn = document.getElementById('sendMsgBtn');
    const chatHistory = document.querySelector('.chat-history');
    const clearChatBtn = document.getElementById('clearChatBtn');
    const toggleHistoryBtn = document.getElementById('toggleHistoryBtn');
    const newChatBtn = document.getElementById('newChatBtn');
    const chatHistoryDrawer = document.getElementById('chatHistoryDrawer');
    const chatSessionList = document.getElementById('chatSessionList');

    toggleHistoryBtn.addEventListener('click', () => {
        chatHistoryDrawer.classList.toggle('open');
    });

    newChatBtn.addEventListener('click', () => {
        activeSessionId = null;
        if (chatHistory) chatHistory.innerHTML = '';
        chatHistoryDrawer.classList.remove('open');
        updateChatHeader(null);
        renderChatSessionList();
        showChatNotice(
            currentLang === 'fr'
                ? 'Nouvelle discussion générée.'
                : 'New chat has been generated.'
        );
    });

    clearChatBtn.addEventListener('click', () => {
        if (chatHistory) chatHistory.innerHTML = '';
        if (activeSessionId) {
            const session = chatSessions.find(s => s.id === activeSessionId);
            if (session) {
                session.messages = [];
                persistChatSessions();
                renderChatSessionList();
            }
        }
        updateChatHeader(null);
        showChatNotice(
            currentLang === 'fr'
                ? 'La discussion a été effacée.'
                : 'Chat has been cleared.'
        );
    });

    function persistChatSessions() {
        vscode.setState({ draft: chatInput.value, activeSessionId, lang: currentLang });
        vscode.postMessage({ command: 'saveChatHistory', payload: chatSessions });
    }

    function ensureActiveSession(firstPromptText) {
        if (activeSessionId) {
            const existing = chatSessions.find(s => s.id === activeSessionId);
            if (existing) return existing;
        }

        const newSession = {
            id: 'chat-' + Date.now(),
            issueId: getCurrentIssueKey(),
            title: firstPromptText.length > 32 ? firstPromptText.slice(0, 32) + '...' : firstPromptText,
            issueTitle: currentActiveError?.issue ? getIssueText(currentActiveError.issue).title : t('generalAoda'),
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            messages: []
        };

        chatSessions.unshift(newSession);
        activeSessionId = newSession.id;
        return newSession;
    }

    function saveMessageToActiveSession(htmlContent, isUser, rawText = '') {
        const session = ensureActiveSession(rawText || 'Chat');
        session.messages.push({ html: htmlContent, isUser, text: isUser ? rawText : undefined });
        session.timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        updateChatHeader(session);
        persistChatSessions();
        renderChatSessionList();
    }

    function loadChatSession(sessionId) {
        const session = chatSessions.find(s => s.id === sessionId);
        if (!session) return;

        activeSessionId = session.id;
        vscode.setState({ draft: chatInput.value, activeSessionId, lang: currentLang });
        if (chatHistory) chatHistory.innerHTML = '';
        session.messages.forEach(m => appendMessage(m.html, m.isUser));
        chatHistoryDrawer.classList.remove('open');
        updateChatHeader(session);
        renderChatSessionList();
    }

    function deleteChatSession(sessionId, event) {
        event.stopPropagation();
        chatSessions = chatSessions.filter(s => s.id !== sessionId);
        if (activeSessionId === sessionId) {
            activeSessionId = null;
            if (chatHistory) chatHistory.innerHTML = '';
            updateChatHeader(null);
        }
        persistChatSessions();
        renderChatSessionList();
    }

    function getCurrentIssueKey() {
        return currentActiveError?.issue?.id || 'general';
    }

    function getScopedSessions() {
        const key = getCurrentIssueKey();
        return chatSessions.filter((s) => (s.issueId || 'general') === key);
    }

    function updateChatHeader(session) {
        if (!chatHeaderTitle) return;
        const baseTitle = t('chatTitle');
        const firstUserMsg = session?.messages?.find(m => m.isUser);
        const rawText = (firstUserMsg?.text || (firstUserMsg ? session?.title : '') || '').trim();

        if (!rawText) {
            chatHeaderTitle.textContent = baseTitle;
            return;
        }

        const words = rawText.split(/\s+/);
        const preview = words.slice(0, 5).join(' ') + (words.length > 5 ? '...' : '');
        chatHeaderTitle.textContent = `${baseTitle} - ${preview}`;
    }

    function showChatNotice(text) {
        if (!chatHistory) return;
        const existing = chatHistory.querySelector?.('.chat-system-notice');
        if (existing) existing.remove();

        const notice = document.createElement('div');
        notice.className = 'chat-system-notice';
        notice.setAttribute('role', 'status');
        notice.textContent = text;
        chatHistory.appendChild(notice);
    }

    function syncChatToCurrentError() {
        const scoped = getScopedSessions();
        if (chatHistory) chatHistory.innerHTML = '';

        if (scoped.length > 0) {
            const latest = scoped[0];
            activeSessionId = latest.id;
            latest.messages.forEach(m => appendMessage(m.html, m.isUser));
            updateChatHeader(latest);
        } else {
            activeSessionId = null;
            updateChatHeader(null);
        }

        renderChatSessionList();
    }

    function renderChatSessionList() {
        if (!chatSessionList) return;
        chatSessionList.innerHTML = '';

        const scopedSessions = getScopedSessions();

        if (scopedSessions.length === 0) {
            chatSessionList.innerHTML = `<div class="history-empty">${escapeHTML(t('noPastChats'))}</div>`;
            return;
        }

        scopedSessions.forEach(session => {
            const item = document.createElement('div');
            item.className = 'history-item' + (session.id === activeSessionId ? ' active' : '');
            item.innerHTML = `
                <div class="history-item-content">
                    <div class="history-item-title">${escapeHTML(session.title)}</div>
                    <div class="history-item-meta">${escapeHTML(session.issueTitle)} • ${escapeHTML(session.timestamp)}</div>
                </div>
                <button class="history-delete-btn" title="Delete chat" aria-label="Delete chat">✕</button>
            `;

            item.addEventListener('click', () => loadChatSession(session.id));
            item.querySelector('.history-delete-btn').addEventListener('click', (e) => deleteChatSession(session.id, e));
            chatSessionList.appendChild(item);
        });
    }

    function appendMessage(text, isUser) {
        const msgDiv = document.createElement('div');
        msgDiv.className = `chat-msg ${isUser ? 'msg-user' : 'msg-bot'}`;
        msgDiv.innerHTML = text;
        chatHistory.appendChild(msgDiv);
        chatHistory.scrollTop = chatHistory.scrollHeight;
    }

    async function sendMessage() {
        const text = chatInput.value.trim();
        if (text === '') return;

        const existingNotice = chatHistory.querySelector?.('.chat-system-notice');
        if (existingNotice) existingNotice.remove();

        const safeUserHtml = escapeHTML(text);
        appendMessage(safeUserHtml, true);
        saveMessageToActiveSession(safeUserHtml, true, text);
        chatInput.value = '';
        vscode.setState({ draft: '', activeSessionId, lang: currentLang });
        const typingId = "typing-" + Date.now();
        const typingDiv = document.createElement('div');
        typingDiv.id = typingId;
        typingDiv.className = 'chat-msg msg-bot';
        typingDiv.innerHTML = `<em>${escapeHTML(t('agentTyping'))}</em>`;
        chatHistory.appendChild(typingDiv);
        chatHistory.scrollTop = chatHistory.scrollHeight;
        vscode.postMessage({
            command: 'askChatbot',
            text: text,
            context: currentActiveError,
            typingId: typingId,
            lang: currentLang
        });
    }
    sendMsgBtn.addEventListener('click', sendMessage);
    chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') sendMessage();
    });

    function formatBotMessage(text) {
        if (!text) return '';
        const escaped = escapeHTML(text);
        return escaped
            .replace(/```[\w]*\n([\s\S]*?)```/g, '<div class="code-block">$1</div>')
            .replace(/`([^`]+)`/g, '<code>$1</code>')
            .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
            .replace(/\n/g, '<br>');
    }

    function escapeHTML(str) {
        return str.replace(/[&<>'"]/g,
            tag => ({
                '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
            }[tag])
        );
    }

    // 5. LANGUAGE TOGGLE
    function applyLanguage(refreshActiveView = false) {
        if (document.documentElement) {
            document.documentElement.lang = currentLang;
        }
        if (langToggleBtn) {
            langToggleBtn.textContent = currentLang === 'en' ? 'FR' : 'EN';
            langToggleBtn.title = currentLang === 'en' ? 'Passer en français' : 'Switch to English';
            langToggleBtn.setAttribute?.('aria-label', langToggleBtn.title);
        }

        const homeSpan = homeBtn?.querySelector?.('span');
        if (homeSpan) homeSpan.textContent = t('home');
        if (scanPageBtn) scanPageBtn.textContent = t('scanPage');
        if (scanRepoBtn) scanRepoBtn.textContent = t('scanRepo');
        if (backBtn) backBtn.textContent = t('back');
        if (undoFixBtn) undoFixBtn.textContent = t('undo');
        if (aodaSummaryCard) aodaSummaryCard.innerHTML = t('summaryHtml');
        const currentSession = chatSessions.find((s) => s.id === activeSessionId);
        updateChatHeader(currentSession || null);
        if (chatHistoryTitle) chatHistoryTitle.textContent = t('chatHistory');
        if (chatInput) chatInput.placeholder = t('chatPlaceholder');
        if (sendMsgBtn) sendMsgBtn.textContent = t('send');
        if (clearChatBtn) clearChatBtn.textContent = t('clear');
        renderChatSessionList();

        vscode.setState({ draft: chatInput?.value || '', activeSessionId, lang: currentLang });
        if (refreshActiveView || currentLang !== 'en') {
            vscode.postMessage({ command: 'setLanguage', lang: currentLang });
        }

        if (refreshActiveView) {
            if (currentActiveError && detailChatView?.classList?.contains('active')) {
                loadErrorDetails(currentActiveError);
            } else if (activeTab === 'page') {
                vscode.postMessage({ command: 'scanCurrentPage' });
            } else if (activeTab === 'repo') {
                vscode.postMessage({ command: 'scanRepository' });
            }
        }
    }

    if (langToggleBtn) {
        langToggleBtn.addEventListener('click', () => {
            currentLang = currentLang === 'en' ? 'fr' : 'en';
            applyLanguage(true);
        });
    }

    chatInput.value = savedState.draft || '';
    activeSessionId = savedState.activeSessionId || null;
    chatInput.addEventListener('input', () => vscode.setState({ draft: chatInput.value, activeSessionId, lang: currentLang }));
    applyLanguage(false);
    vscode.postMessage({ command: 'ready' });
    vscode.postMessage({ command: 'getChatHistory' });
});