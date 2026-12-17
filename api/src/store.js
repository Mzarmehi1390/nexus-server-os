const { createStore } = require('./storeFactory');
const store = createStore();
module.exports = store;
module.exports.createStore = createStore;
