import type { Review } from '@tessera/shared';

interface ReviewItemProps {
  review: Review;
}

export function ReviewItem({ review }: ReviewItemProps) {
  const stars = '★'.repeat(review.rating) + '☆'.repeat(Math.max(0, 5 - review.rating));
  return (
    <article className="review-card">
      <div className="review-header">
        <strong className="review-author">{review.authorName}</strong>
        <span className="review-stars" aria-label={`${review.rating} out of 5 stars`}>{stars}</span>
        <time className="review-time">{new Date(review.createdAt).toLocaleString()}</time>
      </div>
      <div className="review-body" dangerouslySetInnerHTML={{ __html: review.body }} />
    </article>
  );
}
