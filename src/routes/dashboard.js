const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// Get dashboard statistics for authenticated user
router.get('/stats', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const userRole = req.user.role;

    let stats = {};

    if (userRole === 'admin' || userRole === 'manager') {
      // Admin/Manager dashboard stats
      
      // Total releases by status
      const { data: releases } = await supabase
        .from('releases')
        .select('status');

      const releaseStats = releases?.reduce((acc, release) => {
        acc[release.status] = (acc[release.status] || 0) + 1;
        return acc;
      }, {}) || {};

      // Total users
      const { count: totalUsers } = await supabase
        .from('users')
        .select('*', { count: 'exact', head: true });

      // Total artists
      const { count: totalArtists } = await supabase
        .from('artists')
        .select('*', { count: 'exact', head: true });

      // Total labels
      const { count: totalLabels } = await supabase
        .from('labels')
        .select('*', { count: 'exact', head: true });

      // Recent submissions (last 7 days)
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

      const { count: recentSubmissions } = await supabase
        .from('form_submissions')
        .select('*', { count: 'exact', head: true })
        .gte('submission_date', sevenDaysAgo.toISOString());

      // Pending approvals
      const { count: pendingApprovals } = await supabase
        .from('releases')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending');

      stats = {
        totalReleases: releases?.length || 0,
        releasesByStatus: releaseStats,
        totalUsers: totalUsers || 0,
        totalArtists: totalArtists || 0,
        totalLabels: totalLabels || 0,
        recentSubmissions: recentSubmissions || 0,
        pendingApprovals: pendingApprovals || 0
      };

    } else {
      // Artist dashboard stats
      
      // User's releases
      const { data: userReleases } = await supabase
        .from('releases')
        .select('status')
        .eq('created_by', userId);

      const userReleaseStats = userReleases?.reduce((acc, release) => {
        acc[release.status] = (acc[release.status] || 0) + 1;
        return acc;
      }, {}) || {};

      // User's form submissions
      const { count: totalSubmissions } = await supabase
        .from('form_submissions')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId);

      // User's pending releases
      const { count: pendingReleases } = await supabase
        .from('releases')
        .select('*', { count: 'exact', head: true })
        .eq('created_by', userId)
        .eq('status', 'pending');

      // User's approved releases
      const { count: approvedReleases } = await supabase
        .from('releases')
        .select('*', { count: 'exact', head: true })
        .eq('created_by', userId)
        .eq('status', 'approved');

      stats = {
        totalReleases: userReleases?.length || 0,
        releasesByStatus: userReleaseStats,
        totalSubmissions: totalSubmissions || 0,
        pendingReleases: pendingReleases || 0,
        approvedReleases: approvedReleases || 0
      };
    }

    res.json({ stats });
  } catch (error) {
    console.error('Dashboard stats error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get recent activity for dashboard
router.get('/activity', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const userRole = req.user.role;
    const { limit = 10 } = req.query;

    let query;

    if (userRole === 'admin' || userRole === 'manager') {
      // Admin/Manager can see all activity
      query = supabase
        .from('form_submissions')
        .select(`
          *,
          releases (
            id,
            title,
            status
          ),
          users (
            id,
            username
          )
        `)
        .order('submission_date', { ascending: false })
        .limit(parseInt(limit));
    } else {
      // Artists can only see their own activity
      query = supabase
        .from('form_submissions')
        .select(`
          *,
          releases (
            id,
            title,
            status
          )
        `)
        .eq('user_id', userId)
        .order('submission_date', { ascending: false })
        .limit(parseInt(limit));
    }

    const { data: activities, error } = await query;

    if (error) {
      return res.status(400).json({ error: 'Failed to fetch activities' });
    }

    res.json({ activities });
  } catch (error) {
    console.error('Dashboard activity error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user's recent releases
router.get('/recent-releases', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const userRole = req.user.role;
    const { limit = 5 } = req.query;

    let query = supabase
      .from('releases')
      .select(`
        *,
        artists (
          id,
          name
        ),
        labels (
          id,
          name
        )
      `)
      .order('created_at', { ascending: false })
      .limit(parseInt(limit));

    // If not admin/manager, only show user's releases
    if (userRole !== 'admin' && userRole !== 'manager') {
      query = query.eq('created_by', userId);
    }

    const { data: releases, error } = await query;

    if (error) {
      return res.status(400).json({ error: 'Failed to fetch recent releases' });
    }

    res.json({ releases });
  } catch (error) {
    console.error('Recent releases error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;