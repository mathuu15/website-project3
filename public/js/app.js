const state = { products: [], category: 'all', query: '', sort: 'featured', isAdmin: false };
const $ = (selector) => document.querySelector(selector);
const grid = $('#productsGrid');
const table = $('#adminTableBody');
const modal = $('#productModal');
const form = $('#productForm');

const money = (value) => new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD'
}).format(Number(value) || 0);

function toast(message, isError = false) {
    const item = document.createElement('div');
    item.className = `toast${isError ? ' error' : ''}`;
    item.textContent = message;
    $('#toastContainer').append(item);
    setTimeout(() => item.remove(), 3300);
}

async function api(url, options = {}) {
    const response = await fetch(url, options);
    let data = {};
    try { data = await response.json(); } catch { /* Empty response body */ }
    if (!response.ok) throw new Error(data.error || 'Something went wrong.');
    return data;
}

async function loadProducts() {
    try {
        state.products = await api('/api/products');
        render();
    } catch (error) {
        toast(error.message, true);
    }
}

function getVisibleProducts() {
    const query = state.query.toLowerCase();
    const products = state.products.filter((product) => {
        const matchesCategory = state.category === 'all' || product.category === state.category;
        const searchable = `${product.name} ${product.category} ${product.description || ''}`.toLowerCase();
        return matchesCategory && searchable.includes(query);
    });
    if (state.sort === 'price-low') products.sort((a, b) => a.price - b.price);
    if (state.sort === 'price-high') products.sort((a, b) => b.price - a.price);
    if (state.sort === 'stock') products.sort((a, b) => b.stock - a.stock);
    return products;
}

function makePlaceholder() {
    const placeholder = document.createElement('div');
    placeholder.className = 'image-placeholder';
    const icon = document.createElement('i');
    icon.className = 'fa-solid fa-microchip';
    placeholder.append(icon);
    return placeholder;
}

function makeProductImage(source, alt, className = '') {
    if (!source) return makePlaceholder();
    const image = document.createElement('img');
    image.src = source;
    image.alt = alt;
    image.loading = 'lazy';
    if (className) image.className = className;
    image.addEventListener('error', () => image.replaceWith(makePlaceholder()), { once: true });
    return image;
}

function renderCategories() {
    const tabs = $('#categoryTabs');
    tabs.replaceChildren();
    const categories = [...new Set(state.products.map((product) => product.category).filter(Boolean))];
    [['all', 'All Items'], ...categories.map((category) => [category, category])].forEach(([value, label]) => {
        const button = document.createElement('button');
        button.className = `cat-tab${state.category === value ? ' active' : ''}`;
        button.dataset.category = value;
        button.textContent = label;
        tabs.append(button);
    });
}

function renderCards(products) {
    grid.replaceChildren();
    products.forEach((product) => {
        const card = document.createElement('article');
        card.className = 'product-card';
        const imageArea = document.createElement('div');
        imageArea.className = 'product-image';
        imageArea.append(makeProductImage(product.image, product.name));
        const stock = document.createElement('span');
        stock.className = `stock-pill${Number(product.stock) < 5 ? ' low' : ''}`;
        stock.textContent = Number(product.stock) === 0 ? 'Out of stock' : `${product.stock} in stock`;
        imageArea.append(stock);

        const info = document.createElement('div');
        info.className = 'product-info';
        const category = document.createElement('span');
        category.className = 'product-category';
        category.textContent = product.category;
        const name = document.createElement('h3');
        name.textContent = product.name;
        const description = document.createElement('p');
        description.textContent = product.description || 'Quality hardware, ready for your next build.';
        const bottom = document.createElement('div');
        bottom.className = 'product-bottom';
        const price = document.createElement('span');
        price.className = 'product-price';
        price.textContent = money(product.price);
        bottom.append(price);
        info.append(category, name, description, bottom);
        card.append(imageArea, info);
        grid.append(card);
    });
}

function renderAdminTable() {
    table.replaceChildren();
    if (!state.isAdmin) return;
    state.products.forEach((product) => {
        const row = document.createElement('tr');
        const productCell = document.createElement('td');
        const productInfo = document.createElement('div');
        productInfo.className = 'admin-product';
        productInfo.append(makeProductImage(product.image, '', 'admin-thumb'));
        const name = document.createElement('strong');
        name.textContent = product.name;
        productInfo.append(name);
        productCell.append(productInfo);
        const category = document.createElement('td');
        category.textContent = product.category;
        const price = document.createElement('td');
        price.textContent = money(product.price);
        const stock = document.createElement('td');
        stock.textContent = product.stock;
        const actions = document.createElement('td');
        [['edit', 'fa-pen', 'Edit'], ['delete', 'fa-trash', 'Delete']].forEach(([action, iconName, label]) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `action-btn ${action}`;
            button.dataset.id = product.id;
            const icon = document.createElement('i');
            icon.className = `fa-solid ${iconName}`;
            button.append(icon, ` ${label}`);
            actions.append(button);
        });
        row.append(productCell, category, price, stock, actions);
        table.append(row);
    });
}

function render() {
    renderCategories();
    const products = getVisibleProducts();
    renderCards(products);
    $('#emptyState').style.display = products.length ? 'none' : 'block';
    $('#statTotalProducts').textContent = state.products.length;
    $('#statTotalStock').textContent = state.products.reduce((total, product) => total + Number(product.stock || 0), 0);
    renderAdminTable();
}

function showView(view) {
    if (view === 'admin' && !state.isAdmin) return openLogin();
    document.querySelectorAll('.view-section').forEach((section) => section.classList.remove('active'));
    $(`#${view}View`).classList.add('active');
    document.querySelectorAll('.nav-btn').forEach((button) => {
        const active = button.id === 'adminNavBtn' ? view === 'admin' : button.dataset.view === view;
        button.classList.toggle('active', active);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setAdminState(authenticated) {
    state.isAdmin = authenticated;
    $('#adminNavBtn').innerHTML = authenticated
        ? '<i class="fa-solid fa-shield-halved"></i> Admin Portal'
        : '<i class="fa-solid fa-shield-halved"></i> Admin Sign In';
    $('#adminLogoutBtn').hidden = !authenticated;
    if (!authenticated && $('#adminView').classList.contains('active')) showView('store');
    renderAdminTable();
}

function openLogin() {
    $('#loginError').textContent = '';
    $('#adminPassword').value = '';
    $('#adminLoginModal').classList.add('open');
    $('#adminPassword').focus();
}
function closeLogin() { $('#adminLoginModal').classList.remove('open'); }

function setImagePreview(source) {
    const card = $('#imagePreviewCard');
    const image = $('#imagePreview');
    if (!source) {
        card.hidden = true;
        image.removeAttribute('src');
        return;
    }
    image.src = source;
    card.hidden = false;
}

function openModal(product) {
    form.reset();
    $('#productId').value = product?.id || '';
    $('#modalTitle').textContent = product ? 'Edit Product' : 'Add New Hardware Product';
    $('#productName').value = product?.name || '';
    $('#productCategory').value = product?.category || '';
    $('#productPrice').value = product?.price ?? '';
    $('#productStock').value = product?.stock ?? '';
    $('#productDescription').value = product?.description || '';
    $('#imageSourceType').value = 'upload';
    $('#imageUploadGroup').style.display = '';
    $('#imageUrlGroup').style.display = 'none';
    setImagePreview(product?.image || '');
    modal.classList.add('open');
}
function closeModal() { modal.classList.remove('open'); }

document.querySelectorAll('.nav-btn').forEach((button) => button.addEventListener('click', () => {
    if (button.id === 'adminNavBtn') return state.isAdmin ? showView('admin') : openLogin();
    showView(button.dataset.view);
}));
$('#footerStoreLink').addEventListener('click', (event) => { event.preventDefault(); showView('store'); });
$('#footerAdminLink').addEventListener('click', (event) => { event.preventDefault(); state.isAdmin ? showView('admin') : openLogin(); });
$('#openAddModalBtn').addEventListener('click', () => openModal());
$('#closeModalBtn').addEventListener('click', closeModal);
$('#cancelModalBtn').addEventListener('click', closeModal);
modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') { closeModal(); closeLogin(); } });
$('#closeLoginBtn').addEventListener('click', closeLogin);
$('#cancelLoginBtn').addEventListener('click', closeLogin);
$('#adminLoginModal').addEventListener('click', (event) => { if (event.target === $('#adminLoginModal')) closeLogin(); });
$('#adminLoginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('#loginSubmitBtn');
    const error = $('#loginError');
    error.textContent = '';
    button.disabled = true;
    button.textContent = 'Signing in...';
    try {
        await api('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: $('#adminPassword').value })
        });
        setAdminState(true);
        closeLogin();
        showView('admin');
        toast('Signed in to the admin portal');
    } catch (loginError) {
        error.textContent = loginError.message;
    } finally {
        button.disabled = false;
        button.textContent = 'Sign In';
    }
});
$('#adminLogoutBtn').addEventListener('click', async () => {
    try {
        await api('/api/auth/logout', { method: 'POST' });
        setAdminState(false);
        toast('You have signed out');
    } catch (error) {
        toast(error.message, true);
    }
});
$('#searchInput').addEventListener('input', (event) => { state.query = event.target.value; render(); });
$('#sortSelect').addEventListener('change', (event) => { state.sort = event.target.value; render(); });
$('#categoryTabs').addEventListener('click', (event) => {
    const button = event.target.closest('[data-category]');
    if (button) { state.category = button.dataset.category; render(); }
});
$('#imageSourceType').addEventListener('change', (event) => {
    const useUrl = event.target.value === 'url';
    $('#imageUrlGroup').style.display = useUrl ? '' : 'none';
    $('#imageUploadGroup').style.display = useUrl ? 'none' : '';
    const existingImage = state.products.find((product) => product.id === $('#productId').value)?.image || '';
    const file = $('#imageFile').files[0];
    setImagePreview(useUrl ? ($('#imageUrl').value || existingImage) : (file ? URL.createObjectURL(file) : existingImage));
});
$('#imageFile').addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (file) setImagePreview(URL.createObjectURL(file));
});
$('#imageUrl').addEventListener('input', (event) => setImagePreview(event.target.value.trim()));
$('#imagePreview').addEventListener('error', () => { $('#imagePreviewCard').hidden = true; });

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = $('#productId').value;
    const source = $('#imageSourceType').value;
    const body = new FormData();
    body.append('name', $('#productName').value.trim());
    body.append('category', $('#productCategory').value.trim());
    body.append('price', $('#productPrice').value);
    body.append('stock', $('#productStock').value);
    body.append('description', $('#productDescription').value.trim());
    if (source === 'url' && $('#imageUrl').value) body.append('imageUrl', $('#imageUrl').value.trim());
    if (source === 'upload' && $('#imageFile').files[0]) body.append('imageFile', $('#imageFile').files[0]);
    const saveButton = $('#saveProductBtn');
    saveButton.disabled = true;
    saveButton.textContent = 'Saving...';
    try {
        await api(id ? `/api/products/${encodeURIComponent(id)}` : '/api/products', { method: id ? 'PUT' : 'POST', body });
        closeModal();
        await loadProducts();
        toast(id ? 'Product updated' : 'Product added to your store');
    } catch (error) {
        toast(error.message, true);
    } finally {
        saveButton.disabled = false;
        saveButton.textContent = 'Save Product';
    }
});

table.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-id]');
    if (!button) return;
    const product = state.products.find((item) => item.id === button.dataset.id);
    if (!product) return;
    if (button.classList.contains('edit')) return openModal(product);
    if (button.classList.contains('delete') && confirm(`Remove “${product.name}” from the store?`)) {
        try {
            await api(`/api/products/${encodeURIComponent(product.id)}`, { method: 'DELETE' });
            await loadProducts();
            toast('Product removed');
        } catch (error) {
            toast(error.message, true);
        }
    }
});

async function initialize() {
    try {
        const auth = await api('/api/auth/status');
        setAdminState(auth.authenticated);
    } catch { /* Product loading below reports connection issues. */ }
    await loadProducts();
}
initialize();
