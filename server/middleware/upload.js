const multer = require('multer');
const path = require('path');
const fs = require('fs');

/**
 * Resolve uploads directory supporting persistent disk mounts (e.g. Render /var/data),
 * explicit environment overrides, or workspace local directories.
 */
function resolveUploadsDir() {
  if (process.env.UPLOADS_DIR) {
    return path.resolve(process.env.UPLOADS_DIR);
  }
  if (process.env.STORAGE_DIR) {
    return path.resolve(process.env.STORAGE_DIR, 'uploads');
  }

  // Check workspace root uploads vs server uploads
  const workspaceUploads = path.resolve(__dirname, '../../uploads');
  const serverUploads = path.resolve(__dirname, '../uploads');

  if (fs.existsSync(workspaceUploads)) return workspaceUploads;
  if (fs.existsSync(serverUploads)) return serverUploads;
  return workspaceUploads;
}

const UPLOADS_DIR = resolveUploadsDir();
const PHOTOS_DIR = path.join(UPLOADS_DIR, 'photos');
const CSVS_DIR = path.join(UPLOADS_DIR, 'csvs');
const SUBMISSIONS_DIR = path.join(UPLOADS_DIR, 'submissions');
const ATTACHMENTS_DIR = path.join(UPLOADS_DIR, 'attachments');
const PORTFOLIO_DIR = path.join(UPLOADS_DIR, 'portfolio');

// Ensure all upload directories exist reliably
[UPLOADS_DIR, PHOTOS_DIR, CSVS_DIR, SUBMISSIONS_DIR, ATTACHMENTS_DIR, PORTFOLIO_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Product photo storage
const photoStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(PHOTOS_DIR)) fs.mkdirSync(PHOTOS_DIR, { recursive: true });
    cb(null, PHOTOS_DIR);
  },
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = (path.extname(file.originalname) || '').toLowerCase().replace(/[^a-z0-9.]/gi, '');
    cb(null, `photo-${unique}${ext || '.jpg'}`);
  },
});

// CSV storage
const csvStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(CSVS_DIR)) fs.mkdirSync(CSVS_DIR, { recursive: true });
    cb(null, CSVS_DIR);
  },
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = (path.extname(file.originalname) || '').toLowerCase().replace(/[^a-z0-9.]/gi, '');
    cb(null, `import-${unique}${ext || '.csv'}`);
  },
});

// Production work submissions storage (photos and videos)
const submissionStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(SUBMISSIONS_DIR)) {
      fs.mkdirSync(SUBMISSIONS_DIR, { recursive: true });
    }
    cb(null, SUBMISSIONS_DIR);
  },
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    // Strict extension sanitization to prevent path traversal or malicious extensions
    const ext = (path.extname(file.originalname) || '').toLowerCase().replace(/[^a-z0-9.]/gi, '');
    cb(null, `submission-${unique}${ext || '.bin'}`);
  },
});

const imageFilter = (_req, file, cb) => {
  const allowed = /jpeg|jpg|png|gif|webp/;
  if (allowed.test(path.extname(file.originalname).toLowerCase())) {
    cb(null, true);
  } else {
    cb(new Error('Only image files are allowed'));
  }
};

const csvFilter = (_req, file, cb) => {
  const allowed = /csv|xlsx|xls/;
  if (allowed.test(path.extname(file.originalname).toLowerCase())) {
    cb(null, true);
  } else {
    cb(new Error('Only CSV/Excel files are allowed'));
  }
};

// Validates images and videos for proof-of-work submissions
const submissionMediaFilter = (_req, file, cb) => {
  const allowedExts = /\.(jpe?g|png|webp|gif|mp4|webm|mov|quicktime|mkv)$/i;
  const allowedMimes = /^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime|x-matroska)|application\/octet-stream)$/i;

  const ext = path.extname(file.originalname).toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (allowedExts.test(ext) || allowedMimes.test(mime)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type. Only JPEG, PNG, WEBP, GIF images and MP4, WebM, MOV videos are allowed.'));
  }
};

// Production request attachments storage (reference images/PDFs)
const attachmentStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(ATTACHMENTS_DIR)) fs.mkdirSync(ATTACHMENTS_DIR, { recursive: true });
    cb(null, ATTACHMENTS_DIR);
  },
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = (path.extname(file.originalname) || '').toLowerCase().replace(/[^a-z0-9.]/gi, '');
    cb(null, `attachment-${unique}${ext || '.bin'}`);
  },
});

const attachmentFilter = (_req, file, cb) => {
  const allowed = /jpeg|jpg|png|gif|webp|pdf|doc|docx/;
  const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
  if (allowed.test(ext) || /^(image\/|application\/pdf)/.test(file.mimetype || '')) {
    cb(null, true);
  } else {
    cb(new Error('Only image or PDF/DOC files are allowed for attachments'));
  }
};

// Crocheter portfolio storage
const portfolioStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(PORTFOLIO_DIR)) fs.mkdirSync(PORTFOLIO_DIR, { recursive: true });
    cb(null, PORTFOLIO_DIR);
  },
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = (path.extname(file.originalname) || '').toLowerCase().replace(/[^a-z0-9.]/gi, '');
    cb(null, `portfolio-${unique}${ext || '.jpg'}`);
  },
});

const uploadPhoto = multer({ storage: photoStorage, fileFilter: imageFilter, limits: { fileSize: 5 * 1024 * 1024 } });
const uploadCsv = multer({ storage: csvStorage, fileFilter: csvFilter, limits: { fileSize: 10 * 1024 * 1024 } });
const uploadSubmissionMedia = multer({
  storage: submissionStorage,
  fileFilter: submissionMediaFilter,
  limits: { fileSize: 50 * 1024 * 1024, files: 10 },
});
const uploadAttachment = multer({
  storage: attachmentStorage,
  fileFilter: attachmentFilter,
  limits: { fileSize: 15 * 1024 * 1024, files: 10 },
});
const uploadPortfolio = multer({
  storage: portfolioStorage,
  fileFilter: imageFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
});

module.exports = {
  uploadPhoto,
  uploadCsv,
  uploadSubmissionMedia,
  uploadAttachment,
  uploadPortfolio,
  UPLOADS_DIR,
  PHOTOS_DIR,
  CSVS_DIR,
  SUBMISSIONS_DIR,
  ATTACHMENTS_DIR,
  PORTFOLIO_DIR,
};
