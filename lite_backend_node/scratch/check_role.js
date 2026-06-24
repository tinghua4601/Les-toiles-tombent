const mongoose = require('../config/mongoose');
const ShopRole = require('../models/ShopRole');

async function checkRole() {
  const roleId = '69f1a26cc03a9a7454598db0';
  console.log(`--- Checking Role permissions for ID: ${roleId} ---`);

  const role = await ShopRole.findById(roleId);
  if (!role) {
    console.log('Role not found!');
  } else {
    console.log('Role Name:', role.name);
    console.log('Permissions:', JSON.stringify(role.permissions, null, 2));
  }

  process.exit(0);
}

checkRole();
