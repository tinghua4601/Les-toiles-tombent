const mongoose = require('../config/mongoose');
const ShopRole = require('../models/ShopRole');
const { ACTIONS } = require('../utils/permissions');

async function update() {
  const allPerms = Object.values(ACTIONS);
  const res = await ShopRole.updateOne(
    { name: /保洁/ },
    { $set: { permissions: allPerms } }
  );
  console.log('角色权限已填满:', res);
  process.exit(0);
}

update();
