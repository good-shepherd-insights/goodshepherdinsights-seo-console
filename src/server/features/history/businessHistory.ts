import { insertRows } from "@/db/runBatch";
import {
  businessPosts,
  businessProfileSnapshots,
  businessQuestions,
  businessReviews,
} from "@/db/schema";
import { bool, int, now, num, read, resultTime, str } from "./fields";

/** my_business_info and business_listings both return profile items. */
export async function keepBusinessProfiles(
  projectId: string,
  _input: unknown,
  data: Record<string, unknown> | Record<string, unknown>[] | null,
) {
  const capturedAt = now();
  const items = data === null ? [] : Array.isArray(data) ? data : [data];
  const rows = items.flatMap((item) => {
    const cid = str(item.cid);
    return cid
      ? [
          {
            projectId,
            cid,
            capturedAt,
            placeId: str(item.place_id),
            title: str(item.title),
            category: str(item.category),
            rating: num(read(item, "rating", "value")),
            reviewCount: int(read(item, "rating", "votes_count")),
            isClaimed: bool(item.is_claimed),
            phone: str(item.phone),
            website: str(item.url),
            address: str(item.address),
            latitude: num(item.latitude),
            longitude: num(item.longitude),
          },
        ]
      : [];
  });
  await insertRows(rows, (tx, chunk) =>
    tx.insert(businessProfileSnapshots).values(chunk).onConflictDoNothing(),
  );
}

export async function keepBusinessQuestions(
  projectId: string,
  _input: unknown,
  items: Record<string, unknown>[],
) {
  const capturedAt = now();
  const rows = items.flatMap((item) => {
    const questionId = str(item.question_id);
    if (!questionId) return [];
    const answer = read(item, "items", "0");
    return [
      {
        projectId,
        questionId,
        cid: str(item.cid),
        question: str(item.question_text) ?? str(item.original_question_text),
        author: str(item.profile_name),
        askedAt: str(item.timestamp),
        answer: str(read(answer, "answer_text")),
        answeredAt: str(read(answer, "timestamp")),
        capturedAt,
      },
    ];
  });
  await insertRows(rows, (tx, chunk) =>
    tx.insert(businessQuestions).values(chunk).onConflictDoNothing(),
  );
}

/**
 * The reviews of one collected reviews task, one row per review. Dated by
 * the task's result, so collecting the same task again keeps nothing new.
 */
export async function keepBusinessReviews(
  projectId: string,
  result: unknown,
  reviews: unknown[],
) {
  const capturedAt = resultTime(result);
  const rows = reviews.flatMap((row) => {
    const reviewId = str(read(row, "review_id"));
    return reviewId
      ? [
          {
            projectId,
            reviewId,
            cid: str(read(result, "cid")),
            placeId: str(read(result, "place_id")),
            businessTitle: str(read(result, "title")),
            rating: num(read(row, "rating", "value")),
            text:
              str(read(row, "review_text")) ??
              str(read(row, "original_review_text")),
            author: str(read(row, "profile_name")),
            publishedAt: str(read(row, "timestamp")),
            ownerAnswer: str(read(row, "owner_answer")),
            ownerAnsweredAt: str(read(row, "owner_timestamp")),
            capturedAt,
          },
        ]
      : [];
  });
  await insertRows(rows, (tx, chunk) =>
    tx.insert(businessReviews).values(chunk).onConflictDoNothing(),
  );
}

/**
 * Profile posts of one collected updates task, keyed by their link (or date
 * and text when they have none) and dated like the reviews.
 */
export async function keepBusinessPosts(
  projectId: string,
  result: unknown,
  items: unknown[],
) {
  const capturedAt = resultTime(result);
  const cid = str(read(result, "cid"));
  const rows = items.flatMap((item) => {
    const postedAt =
      str(read(item, "timestamp")) ?? str(read(item, "post_date"));
    const text = str(read(item, "post_text")) ?? str(read(item, "snippet"));
    const url = str(read(item, "url"));
    const postKey =
      url ?? (postedAt || text ? `${postedAt ?? ""}|${text ?? ""}` : null);
    return postKey
      ? [{ projectId, postKey, cid, postedAt, text, url, capturedAt }]
      : [];
  });
  await insertRows(rows, (tx, chunk) =>
    tx.insert(businessPosts).values(chunk).onConflictDoNothing(),
  );
}
