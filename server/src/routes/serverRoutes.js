import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  deleteLeaveServer,
  getAutomodRules,
  getChannels,
  getMyServers,
  getServer,
  patchAutomodRule,
  patchRole,
  patchServer,
  patchServerMember,
  postAddServerMember,
  postAutomodRule,
  postCreateChannel,
  postCreateRole,
  postCreateServer,
  postJoinServer,
  removeAutomodRule,
  removeRole,
  removeServer,
} from '../controllers/serverController.js';
import {
  getServerSearch,
  getStickers,
  postServerSticker,
  removeServerSticker,
} from '../controllers/chatRichController.js';

const router = Router();
router.use(requireAuth);

router.get('/', getMyServers);
router.post('/', postCreateServer);
router.get('/:serverId', getServer);
router.patch('/:serverId', patchServer);
router.delete('/:serverId', removeServer);

router.post('/:serverId/join', postJoinServer);
router.delete('/:serverId/leave', deleteLeaveServer);
router.post('/:serverId/members', postAddServerMember);
router.patch('/:serverId/members/:userId', patchServerMember);

router.post('/:serverId/roles', postCreateRole);
router.patch('/:serverId/roles/:roleId', patchRole);
router.delete('/:serverId/roles/:roleId', removeRole);

router.get('/:serverId/channels', getChannels);
router.post('/:serverId/channels', postCreateChannel);

router.get('/:serverId/automod', getAutomodRules);
router.post('/:serverId/automod', postAutomodRule);
router.patch('/:serverId/automod/:ruleId', patchAutomodRule);
router.delete('/:serverId/automod/:ruleId', removeAutomodRule);

router.get('/:serverId/stickers', getStickers);
router.post('/:serverId/stickers', postServerSticker);
router.delete('/:serverId/stickers/:stickerId', removeServerSticker);

router.get('/:serverId/search', getServerSearch);

export default router;
