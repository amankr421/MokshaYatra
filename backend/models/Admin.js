const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const adminSchema = new mongoose.Schema({
    email: {
        type: String,
        required: true,
        unique: true
    },
    password: {
        type: String,
        required: true
    },
    name: {
        type: String,
        required: true
    },
    role: {
        type: String,
        enum: ['admin', 'superadmin'],
        default: 'admin'
    },
    lastLogin: {
        type: Date
    },
    sessionHash: { type: String, select: false },
    sessionExpiresAt: Date,
    trustedDeviceHash: { type: String, select: false },
    trustedDeviceAgent: { type: String, select: false },
    trustedDeviceExpiresAt: Date,
    lastTotpCounter: { type: Number, select: false },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

adminSchema.index({ sessionHash: 1 }, { unique: true, sparse: true });
adminSchema.statics.hashPassword = (password) => bcrypt.hash(password, 10);

// Hash password before saving
adminSchema.pre('save', async function(next) {
    if (!this.isModified('password')) return next();
    
    try {
        const salt = await bcrypt.genSalt(10);
        this.password = await bcrypt.hash(this.password, salt);
        next();
    } catch (error) {
        next(error);
    }
});

// Compare password method
adminSchema.methods.comparePassword = async function(candidatePassword) {
    return await bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('Admin', adminSchema);
