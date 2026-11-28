import { asyncHandler } from '../utils/errors.js';
import { getDashboardSummary } from '../services/dashboardService.js';

export const getDashboard = asyncHandler(async (req, res) => {
  const data = await getDashboardSummary(req.user.id);
  res.json(data);
});
