const express = require('express');
const bcrypt = require('bcryptjs');
const { supabase } = require('../config/supabase');
const { authenticateToken, requireRole } = require('../middleware/auth');

const router = express.Router();

// Get all users (admin only)
router.get('/', 
  authenticateToken, 
  requireRole(['admin']), 
  async (req, res) => {
    try {
      const { page = 1, limit = 10, role, search } = req.query;
      const offset = (page - 1) * limit;

      let query = supabase
        .from('users')
        .select('id, username, email, role, is_active, created_at, last_login', { count: 'exact' })
        .order('created_at', { ascending: false });

      if (role) {
        query = query.eq('role', role);
      }

      if (search) {
        query = query.or(`username.ilike.%${search}%,email.ilike.%${search}%`);
      }

      query = query.range(offset, offset + limit - 1);

      const { data: users, error, count } = await query;

      if (error) {
        return res.status(400).json({ error: 'Failed to fetch users' });
      }

      res.json({
        users,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: count,
          pages: Math.ceil(count / limit)
        }
      });
    } catch (error) {
      console.error('Get users error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Get single user by ID
router.get('/:id', 
  authenticateToken, 
  requireRole(['admin']), 
  async (req, res) => {
    try {
      const { id } = req.params;

      const { data: user, error } = await supabase
        .from('users')
        .select('id, username, email, role, is_active, created_at, last_login')
        .eq('id', id)
        .single();

      if (error || !user) {
        return res.status(404).json({ error: 'User not found' });
      }

      res.json({ user });
    } catch (error) {
      console.error('Get user error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Update user
router.put('/:id', 
  authenticateToken, 
  requireRole(['admin']), 
  async (req, res) => {
    try {
      const { id } = req.params;
      const { username, email, role, is_active } = req.body;

      const updateData = {
        updated_at: new Date().toISOString()
      };

      if (username) updateData.username = username;
      if (email) updateData.email = email;
      if (role) updateData.role = role;
      if (typeof is_active === 'boolean') updateData.is_active = is_active;

      const { data: user, error } = await supabase
        .from('users')
        .update(updateData)
        .eq('id', id)
        .select('id, username, email, role, is_active, created_at, last_login')
        .single();

      if (error) {
        return res.status(400).json({ error: 'Failed to update user' });
      }

      res.json({
        message: 'User updated successfully',
        user
      });
    } catch (error) {
      console.error('Update user error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Change user password
router.patch('/:id/password', 
  authenticateToken, 
  requireRole(['admin']), 
  async (req, res) => {
    try {
      const { id } = req.params;
      const { password } = req.body;

      if (!password || password.length < 6) {
        return res.status(400).json({ 
          error: 'Password must be at least 6 characters long' 
        });
      }

      const saltRounds = 12;
      const hashedPassword = await bcrypt.hash(password, saltRounds);

      const { error } = await supabase
        .from('users')
        .update({ 
          password: hashedPassword,
          updated_at: new Date().toISOString()
        })
        .eq('id', id);

      if (error) {
        return res.status(400).json({ error: 'Failed to update password' });
      }

      res.json({ message: 'Password updated successfully' });
    } catch (error) {
      console.error('Change password error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Deactivate user
router.patch('/:id/deactivate', 
  authenticateToken, 
  requireRole(['admin']), 
  async (req, res) => {
    try {
      const { id } = req.params;

      const { data: user, error } = await supabase
        .from('users')
        .update({ 
          is_active: false,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .select('id, username, email, role, is_active')
        .single();

      if (error) {
        return res.status(400).json({ error: 'Failed to deactivate user' });
      }

      res.json({
        message: 'User deactivated successfully',
        user
      });
    } catch (error) {
      console.error('Deactivate user error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Delete user
router.delete('/:id', 
  authenticateToken, 
  requireRole(['admin']), 
  async (req, res) => {
    try {
      const { id } = req.params;

      // Prevent admin from deleting themselves
      if (id === req.user.id) {
        return res.status(400).json({ error: 'Cannot delete your own account' });
      }

      const { error } = await supabase
        .from('users')
        .delete()
        .eq('id', id);

      if (error) {
        return res.status(400).json({ error: 'Failed to delete user' });
      }

      res.json({ message: 'User deleted successfully' });
    } catch (error) {
      console.error('Delete user error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

module.exports = router;