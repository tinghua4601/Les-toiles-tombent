const Complaint = require('../models/Complaint');
const ShopInfo = require('../models/ShopInfo');
const User = require('../models/User');

module.exports = {
  get: {
    // 获取举报列表 (仅限管理员)
    async list(ctx, next) {
      if (!ctx.state.user.identity.includes('admin')) {
        ctx.body = { msg: '权限不足' };
        ctx.status = 403;
        return;
      }
      let { page = 0, size = 10, status, keyword } = ctx.query;
      let filter = {};
      if (status) filter.status = status;
      if (keyword) {
        filter.$or = [
          { content: { $regex: keyword, $options: 'i' } },
          { type: { $regex: keyword, $options: 'i' } }
        ];
      }
      
      const total = await Complaint.countDocuments(filter);
      const complaints = await Complaint.find(filter)
        .sort({ createdAt: -1 })
        .skip(page * size)
        .limit(size);

      // 手动聚合用户信息和店铺信息
      const userIds = [...new Set(complaints.map(item => item.userId))];
      const shopIds = [...new Set(complaints.map(item => item.shopId))];

      const [users, shops] = await Promise.all([
        User.find({ _id: { $in: userIds } }).select('name username phone'),
        ShopInfo.find({ _id: { $in: shopIds } }).select('shopName userId')
      ]);

      const userMap = users.reduce((acc, user) => {
        acc[user._id.toString()] = user;
        return acc;
      }, {});

      const shopMap = shops.reduce((acc, shop) => {
        acc[shop._id.toString()] = shop;
        return acc;
      }, {});

      // 获取商家用户信息
      const merchantIds = [...new Set(shops.map(s => s.userId).filter(id => id))];
      const merchants = await User.find({ _id: { $in: merchantIds } }).select('phone');
      const merchantMap = merchants.reduce((acc, merchant) => {
        acc[merchant._id.toString()] = merchant.phone;
        return acc;
      }, {});

      const content = complaints.map(item => {
        const doc = item.toObject();
        const user = userMap[item.userId];
        const shop = shopMap[item.shopId];
        const merchantPhone = shop ? merchantMap[shop.userId] : null;
        return {
          ...doc,
          userName: user ? (user.name || user.username) : '未知用户',
          userPhone: user ? user.phone : '未知',
          shopName: shop ? shop.shopName : '未知店铺',
          merchantPhone: merchantPhone || '未知'
        };
      });
        
      ctx.body = {
        data: { content, total },
        msg: '查询成功'
      };
    },
    // 获取详情
    async detail(ctx, next) {
      let { id } = ctx.query;
      const complaint = await Complaint.findOne({ _id: id });
      ctx.body = { data: complaint, msg: '查询成功' };
    }
  },
  post: {
    // 提交举报
    async submit(ctx, next) {
      const { shopId, type, content, images } = ctx.request.body;
      const userId = ctx.state.user.id;

      if (!shopId || !type || !content) {
        ctx.body = { msg: '请填写完整的举报信息' };
        ctx.status = 400;
        return;
      }

      try {
        const complaint = new Complaint({
          userId,
          shopId,
          type,
          content,
          images: images || []
        });
        await complaint.save();
        ctx.body = { msg: '举报提交成功，我们将尽快处理' };
      } catch (error) {
        console.error('提交举报失败:', error);
        ctx.body = { msg: '提交失败，请稍后重试' };
        ctx.status = 500;
      }
    },
    // 处理举报 (仅限管理员)
    async process(ctx, next) {
      if (!ctx.state.user.identity.includes('admin')) {
        ctx.body = { msg: '权限不足' };
        ctx.status = 403;
        return;
      }
      const { id, status, adminRemark, blockShop } = ctx.request.body;
      
      try {
        const complaint = await Complaint.findOneAndUpdate(
          { _id: id },
          { status, adminRemark },
          { new: true }
        );
        
        if (blockShop && complaint) {
          await ShopInfo.updateOne(
            { _id: complaint.shopId },
            { isBlocked: true, blockReason: `违规举报处置: ${adminRemark}` }
          );
        }
        
        ctx.body = { msg: '处理成功' };
      } catch (error) {
        console.error('处理举报失败:', error);
        ctx.body = { msg: '处理失败' };
        ctx.status = 500;
      }
    }
  }
};
