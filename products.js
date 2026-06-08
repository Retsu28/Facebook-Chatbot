/**
 * Product catalog for the Messenger order bot.
 * 
 * To customize your catalog:
 *   - Edit the items below with your own products
 *   - Each product needs: id, name, price, and emoji
 *   - Keep IDs short (they're used in quick-reply payloads which have a 1000-char limit)
 */

const products = [
  {
    id: "white_tee",
    name: "Classic White Tee",
    price: 299,
    emoji: "👕",
  },
  {
    id: "denim_tote",
    name: "Denim Tote Bag",
    price: 450,
    emoji: "👜",
  },
  {
    id: "snapback",
    name: "Snapback Cap",
    price: 380,
    emoji: "🧢",
  },
  {
    id: "hoodie",
    name: "Graphic Hoodie",
    price: 750,
    emoji: "🧥",
  },
];

/**
 * Look up a product by its ID.
 * @param {string} id - The product ID (e.g. "white_tee")
 * @returns {object|undefined}
 */
function getProductById(id) {
  return products.find((p) => p.id === id);
}

/**
 * Format a price in Philippine Pesos.
 * @param {number} amount
 * @returns {string} e.g. "₱299"
 */
function formatPrice(amount) {
  return `₱${amount.toLocaleString()}`;
}

module.exports = { products, getProductById, formatPrice };
