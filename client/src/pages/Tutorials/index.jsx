import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../api/index';
import { PageHeader, Spinner, EmptyState } from '../../components/UI/Primitives';
import { IconSearch, IconClose } from '../../components/UI/Icons';

const CATEGORIES = [
  'All',
  'Beginner Basics',
  'Amigurumi',
  'Granny Square',
  'Wearables / Cardigans',
  'Stitch Tutorials',
  'Flowers & Motifs',
];

export default function Tutorials() {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [activeVideo, setActiveVideo] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['tutorials', selectedCategory, activeQuery],
    queryFn: () =>
      api
        .get('/tutorials/search', {
          params: {
            category: selectedCategory === 'All' ? '' : selectedCategory,
            q: activeQuery,
          },
        })
        .then((r) => r.data),
  });

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setActiveQuery(searchQuery.trim());
  };

  const handleCategoryClick = (cat) => {
    setSelectedCategory(cat);
  };

  const items = data?.items || [];
  const isLiveApi = data?.source === 'youtube_api';
  const isConfigured = data?.configured;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Crochet Pattern Finder & Tutorials"
        subtitle="Discover stitches, video walkthroughs, amigurumi guides, and project inspiration directly within Knotique"
        actions={
          isLiveApi ? (
            <span className="badge bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/35">
              <span className="w-2 h-2 rounded-full bg-[#193C32]" />
              Live YouTube Data API
            </span>
          ) : (
            <span className="badge bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35">
              Curated Crochet Library
            </span>
          )
        }
      />

      {!isConfigured && (
        <div className="p-4 bg-[#F3F7F3] border border-[#DCE8DC] rounded-xl flex items-center justify-between flex-wrap gap-2 text-xs text-[#26332F]">
          <span>
            Browsing hand-picked crochet masterclasses and patterns. To search all of YouTube live, set{' '}
            <code className="bg-white px-1.5 py-0.5 rounded border border-[#E9E5DB] text-[#193C32] font-mono">
              YOUTUBE_API_KEY
            </code>{' '}
            in your environment.
          </span>
        </div>
      )}

      {/* Search Bar & Quick Categories */}
      <div className="card p-5 space-y-4">
        <form onSubmit={handleSearchSubmit} className="flex gap-2.5">
          <div className="relative flex-1">
            <IconSearch className="w-4 h-4 text-[#7A827D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search crochet patterns, stitches (e.g. waffle stitch, bucket hat, baby blanket)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input input-sm pl-10"
            />
          </div>
          <button type="submit" className="btn-primary btn-sm px-5 shrink-0">
            Search
          </button>
          {activeQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveQuery('');
              }}
              className="btn-secondary btn-sm shrink-0"
            >
              Clear
            </button>
          )}
        </form>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {CATEGORIES.map((cat) => {
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                onClick={() => handleCategoryClick(cat)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                  isSelected
                    ? 'bg-[#193C32] text-white shadow-sm'
                    : 'bg-[#F7F6F1] text-[#7A827D] border border-[#E9E5DB] hover:text-[#26332F]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Video Results Grid */}
      {isLoading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<IconSearch className="w-5 h-5" />}
          title="No tutorials found"
          description="Try another search term or pick a different category."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {items.map((video) => (
            <div
              key={video.id}
              className="card p-0 overflow-hidden hover:shadow-card-hover transition-all group flex flex-col justify-between"
            >
              <div
                onClick={() => setActiveVideo(video)}
                className="relative aspect-video bg-[#F7F6F1] overflow-hidden cursor-pointer"
              >
                <img
                  src={video.thumbnail}
                  alt={video.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-[#142F28]/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <div className="w-11 h-11 rounded-full bg-[#193C32]/90 text-white flex items-center justify-center text-base shadow-lg pl-0.5">
                    ▶
                  </div>
                </div>
                {video.category && (
                  <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-medium bg-[#142F28]/85 text-white">
                    {video.category}
                  </span>
                )}
              </div>

              <div className="p-4 flex flex-col justify-between flex-1">
                <div>
                  <h3
                    onClick={() => setActiveVideo(video)}
                    className="font-semibold text-[#26332F] text-sm line-clamp-2 cursor-pointer hover:text-[#193C32] transition-colors"
                    title={video.title}
                  >
                    {video.title}
                  </h3>
                  <p className="text-xs text-[#475E4B] font-medium mt-1">{video.channelTitle}</p>
                  {video.description && (
                    <p className="text-xs text-[#7A827D] line-clamp-2 mt-2" title={video.description}>
                      {video.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-[#F1EFE8] flex items-center justify-between gap-2">
                  <button
                    onClick={() => setActiveVideo(video)}
                    className="btn-primary btn-sm flex-1 text-xs"
                  >
                    Watch Video
                  </button>
                  <a
                    href={`https://www.youtube.com/watch?v=${video.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary btn-sm px-2.5 text-xs"
                    title="Open on YouTube"
                  >
                    ↗
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Embedded Video Modal */}
      {activeVideo && (
        <div
          onClick={() => setActiveVideo(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#142F28]/70 backdrop-blur-sm animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-[#E9E5DB] shadow-modal w-full max-w-4xl overflow-hidden max-h-[92vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E9E5DB] bg-[#FAF9F5]">
              <div className="truncate pr-4">
                <h3 className="font-semibold text-[#26332F] text-base truncate">{activeVideo.title}</h3>
                <p className="text-xs text-[#475E4B] font-medium">{activeVideo.channelTitle}</p>
              </div>
              <button
                onClick={() => setActiveVideo(null)}
                className="btn-ghost btn-sm w-8 h-8 p-0"
                aria-label="Close video"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </div>

            <div className="relative aspect-video w-full bg-black">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${activeVideo.id}?autoplay=1&rel=0`}
                title={activeVideo.title}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>

            <div className="p-4 bg-[#FAF9F5] border-t border-[#E9E5DB] flex items-center justify-between flex-wrap gap-3 text-xs">
              <p className="text-[#7A827D] line-clamp-2 max-w-2xl">{activeVideo.description}</p>
              <a
                href={`https://www.youtube.com/watch?v=${activeVideo.id}`}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary btn-sm shrink-0"
              >
                Open in YouTube ↗
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
