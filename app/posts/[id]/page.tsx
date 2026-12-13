"use client";

import { supabase } from "@/lib/supabase";
import { updatePostSafely } from "@/lib/postUpdate";
import { notifyMatchesForUpdatedPost } from "@/lib/postMatchNotifications";
import {
  validatePhonePost,
  showsBatteryHealth,
  lockKindFor,
  STORAGE_OPTIONS,
  LOCK_STATES,
  WANT_LOCK_STATES,
  normalizeWantLockStatus,
  PHONE_CATEGORY_LABELS,
  CONDITIONS,
} from "@/lib/phoneListingRules";
import {
  ArrowLeft,
  Calendar,
  CheckCircle,
  DollarSign,
  Edit,
  Eye,
  FileText,
  Heart,
  Image,
  MapPin,
  MessageSquare,
  Save,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";

// Real Supabase host — the data client points at /api/supabase, so its
// getPublicUrl() would produce an admin-site URL that the mobile app cannot load.
const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://fbmvuhcrvswbttbhioux.supabase.co";

// The model catalog rarely changes; reuse it while moving between posts.
let modelsCache: { id: string; brand: string; name: string; sort_order: number }[] | null = null;
let modelsCacheAt = 0;
const MODELS_CACHE_MS = 5 * 60 * 1000;

interface PostDetail {
  id: string;
  user_id: string;
  type: string;
  title: string;
  description: string;
  category: string;
  model: string | null;
  location: string;
  price: number;
  images: string[];
  status: string;
  likes_count: number;
  comments_count: number;
  created_at: string;
  updated_at: string;
  condition?: string | null;
  storage_gb?: number | null;
  battery_health_pct?: number | null;
  lock_status?: string | null;
  imei_last4?: string | null;
  repair_history?: string | null;
  box_included?: boolean | null;
  accessories?: string[] | null;
  want_storage_gb?: number | null;
  want_battery_min_pct?: number | null;
  want_condition?: string | null;
  want_lock_status?: string | null;
  want_box_included?: boolean | null;
  want_accessories?: string[] | null;
  user?: {
    display_name: string;
    avatar_url: string;
    verified: boolean;
    rating: number;
  };
}

interface Comment {
  id: string;
  user_id: string;
  content: string;
  created_at: string;
  user?: {
    display_name: string;
    avatar_url: string;
  };
}

export default function PostDetailPage() {
  const params = useParams();
  const router = useRouter();
  const postId = params.id as string;

  const [post, setPost] = useState<PostDetail | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<"details" | "comments">("details");
  const [editing, setEditing] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [commentToDelete, setCommentToDelete] = useState<string | null>(null);
  const [models, setModels] = useState<
    { id: string; brand: string; name: string; sort_order: number }[]
  >([]);

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    category: "",
    model: "",
    location: "",
    price: 0,
    status: "active",
    images: [] as string[],
    condition: "",
    storage_gb: "",
    battery_health_pct: "",
    lock_status: "unknown",
    imei_last4: "",
    repair_history: "",
    box_included: false,
    accessories: "",
    want_storage_gb: "",
    want_battery_min_pct: "",
    want_condition: "Any",
    want_lock_status: "any",
    want_box_included: false,
    want_accessories: "",
  });
  const [notice, setNotice] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);
  const [uploadingImages, setUploadingImages] = useState(false);

  const supabaseClient = supabase!;

  useEffect(() => {
    if (postId) {
      void fetchPost(true);
      void fetchComments();
    }
  }, [postId]);

  // Keep the brand + model pickers in sync with the admin-managed catalog.
  useEffect(() => {
    async function fetchCatalog() {
      if (modelsCache && Date.now() - modelsCacheAt < MODELS_CACHE_MS) {
        setModels(modelsCache);
        return;
      }
      // Brands are fixed to Samsung/iPhone by phoneListingRules; only the
      // model catalog needs to be loaded here.
      const { data } = await supabaseClient
        .from("phone_models")
        .select("id, brand, name, sort_order")
        .eq("enabled", true)
        .order("sort_order", { ascending: true });
      if (data) {
        modelsCache = data;
        modelsCacheAt = Date.now();
        setModels(data);
      }
    }
    fetchCatalog();
  }, [supabaseClient]);

  async function fetchPost(showSpinner = false) {
    if (showSpinner) setLoading(true);

    const { data: postData } = await supabaseClient
      .from("posts")
      .select("*")
      .eq("id", postId)
      .single();

    if (postData) {
      const { data: userData } = await supabaseClient
        .from("profiles")
        .select("display_name, avatar_url, verified, rating")
        .eq("id", postData.user_id)
        .single();

      setPost({ ...postData, user: userData });
      const asText = (value: string[] | null | undefined) =>
        Array.isArray(value) ? value.join(", ") : "";
      setFormData({
        title: postData.title || "",
        description: postData.description || "",
        category: postData.category || "",
        model: postData.model || "",
        location: postData.location || "",
        price: postData.price || 0,
        status: postData.status || "active",
        images: postData.images || [],
        condition: postData.condition || "",
        storage_gb: postData.storage_gb ? String(postData.storage_gb) : "",
        battery_health_pct: postData.battery_health_pct
          ? String(postData.battery_health_pct)
          : "",
        lock_status: postData.lock_status || "unknown",
        imei_last4: postData.imei_last4 || "",
        repair_history: postData.repair_history || "",
        box_included: postData.box_included ?? false,
        accessories: asText(postData.accessories),
        want_storage_gb: postData.want_storage_gb
          ? String(postData.want_storage_gb)
          : "",
        want_battery_min_pct: postData.want_battery_min_pct
          ? String(postData.want_battery_min_pct)
          : "",
        want_condition: postData.want_condition || "Any",
        want_lock_status: normalizeWantLockStatus(postData.want_lock_status),
        want_box_included: postData.want_box_included ?? false,
        want_accessories: asText(postData.want_accessories),
      });
    }
    if (showSpinner) setLoading(false);
  }

  async function fetchComments() {
    const { data } = await supabaseClient
      .from("comments")
      .select("*")
      .eq("post_id", postId)
      .order("created_at", { ascending: false });

    if (data && data.length > 0) {
      // One profile lookup instead of one per comment.
      const userIds = Array.from(new Set(data.map((comment) => comment.user_id).filter(Boolean)));
      const { data: users } = userIds.length
        ? await supabaseClient
            .from("profiles")
            .select("id, display_name, avatar_url")
            .in("id", userIds)
        : { data: [] };
      const userMap = new Map((users || []).map((user) => [user.id, user]));
      const commentsWithUsers = data.map((comment) => ({
        ...comment,
        user: userMap.get(comment.user_id) || undefined,
      }));
      setComments(commentsWithUsers);
    } else {
      setComments([]);
    }
  }

  async function handleSave() {
    if (!post) return;
    const isOffer = post.type === "offer";
    const problem = validatePhonePost({
      title: formData.title,
      category: formData.category,
      isOffer,
      hasPhoto: formData.images.length > 0,
      price: formData.price,
    });
    if (problem) {
      setNotice({ message: problem, type: "error" });
      return;
    }

    setSaving(true);
    setNotice(null);
    const accessories = (value: string) =>
      value.split(",").map((item) => item.trim()).filter(Boolean);
    const numericOrNull = (value: string) => {
      const parsed = parseInt(value, 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    };

    // Offer posts describe the phone; need posts describe what the buyer wants.
    // IMEI and repair history are never written for a need post.
    const payload: Record<string, unknown> = {
      title: formData.title.trim(),
      description: formData.description.trim() || null,
      category: formData.category.trim(),
      model: formData.model.trim() || null,
      location: formData.location.trim() || null,
      price: formData.price,
      status: formData.status,
      updated_at: new Date().toISOString(),
      images: formData.images,
      condition: isOffer ? formData.condition || null : null,
      storage_gb: isOffer
        ? numericOrNull(formData.storage_gb)
        : numericOrNull(formData.want_storage_gb),
      battery_health_pct:
        isOffer && showsBatteryHealth(formData.category)
          ? numericOrNull(formData.battery_health_pct)
          : null,
      // lock_status is seller-only; buyer preference belongs in want_lock_status.
      lock_status: isOffer ? formData.lock_status || "unknown" : null,
      want_lock_status: isOffer
        ? null
        : normalizeWantLockStatus(formData.want_lock_status),
      box_included: isOffer ? formData.box_included : formData.want_box_included,
      accessories: isOffer
        ? accessories(formData.accessories)
        : accessories(formData.want_accessories),
      imei_last4: isOffer ? formData.imei_last4.trim() || null : null,
      repair_history: isOffer ? formData.repair_history.trim() || null : null,
      want_storage_gb: isOffer ? null : numericOrNull(formData.want_storage_gb),
      want_battery_min_pct:
        !isOffer && showsBatteryHealth(formData.category)
          ? numericOrNull(formData.want_battery_min_pct)
          : null,
      want_condition: isOffer ? null : formData.want_condition || "Any",
      want_box_included: isOffer ? false : formData.want_box_included,
      want_accessories: isOffer ? null : accessories(formData.want_accessories),
    };

    const { error } = await updatePostSafely(supabaseClient, postId, payload);
    if (!error) {
      let notifiedUsers = 0;
      if (formData.status === "active") {
        try {
          const result = await notifyMatchesForUpdatedPost(
            supabaseClient,
            {
              ...post,
              ...payload,
              type: post.type,
              status: formData.status,
              description: payload.description as string | null,
            },
            `admin-edit-${postId}-${Date.now()}`
          );
          notifiedUsers = result.notifiedUsers;
        } catch (notifyError) {
          console.error("Error sending match notifications:", notifyError);
        }
      }

      setEditing(false);
      setNotice({
        message:
          notifiedUsers > 0
            ? `Post updated · ${notifiedUsers} match notification${notifiedUsers === 1 ? "" : "s"} sent`
            : "Post updated",
        type: "success",
      });
      fetchPost();
    } else {
      setNotice({ message: error.message || "Could not update post", type: "error" });
    }
    setSaving(false);
  }

  async function handleStatusChange(newStatus: string) {
    setFormData({ ...formData, status: newStatus });
    const { error } = await supabaseClient
      .from("posts")
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq("id", postId);

    if (error) {
      setNotice({ message: error.message || "Could not update status", type: "error" });
      return;
    }

    let notifiedUsers = 0;
    if (newStatus === "active" && post) {
      try {
        const result = await notifyMatchesForUpdatedPost(
          supabaseClient,
          { ...post, status: newStatus },
          `admin-status-${postId}-${Date.now()}`
        );
        notifiedUsers = result.notifiedUsers;
      } catch (notifyError) {
        console.error("Error sending match notifications:", notifyError);
      }
    }

    setNotice({
      message:
        notifiedUsers > 0
          ? `Status updated · ${notifiedUsers} match notification${notifiedUsers === 1 ? "" : "s"} sent`
          : "Status updated",
      type: "success",
    });
    fetchPost();
  }

  async function handleDelete() {
    setSaving(true);
    const { error } = await supabaseClient
      .from("posts")
      .delete()
      .eq("id", postId);

    if (!error) {
      router.push("/?tab=posts");
    }
    setSaving(false);
  }

  async function handleDeleteComment(commentId: string) {
    setSaving(true);
    const { error } = await supabaseClient
      .from("comments")
      .delete()
      .eq("id", commentId);

    if (!error) {
      fetchComments();
    }
    setSaving(false);
  }

  async function handleImageUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setUploadingImages(true);
    setNotice(null);
    const newImages: string[] = [];
    const uploadErrors: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const filePath = `${Date.now()}_${Math.random().toString(36).substring(2)}_${safeName}`;

      // Same bucket and path style used by the mobile app and admin create form.
      const { error } = await supabaseClient.storage
        .from("post-images")
        .upload(filePath, file, {
          upsert: true,
          contentType: file.type || undefined,
        });

      if (error) {
        console.error("Error uploading image:", error);
        uploadErrors.push(`${file.name}: ${error.message || "upload failed"}`);
        continue;
      }

      // Same public URL format used by the mobile app and admin create form.
      newImages.push(
        `${supabaseUrl}/storage/v1/object/public/post-images/${filePath}`
      );
    }

    if (newImages.length > 0) {
      setFormData((prev) => ({
        ...prev,
        images: [...prev.images, ...newImages],
      }));
    }

    if (uploadErrors.length > 0) {
      setNotice({
        message: `Could not upload ${uploadErrors.join("; ")}`,
        type: "error",
      });
    }

    // Allow choosing the same file again after a failed/successful upload.
    event.target.value = "";
    setUploadingImages(false);
  }

  function handleRemoveImage(index: number) {
    setFormData((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== index),
    }));
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-4 border-blue-600 border-t-transparent mx-auto mb-4"></div>
          <p className="text-slate-600">Loading post...</p>
        </div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-24 h-24 mx-auto mb-4 rounded-full bg-slate-200 flex items-center justify-center">
            <FileText className="w-12 h-12 text-slate-400" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900">Post not found</h2>
          <button
            onClick={() => router.back()}
            className="mt-4 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            Go back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {notice && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div
            className={`rounded-xl px-4 py-3 text-sm font-medium ${
              notice.type === "error"
                ? "bg-red-50 text-red-700 border border-red-200"
                : "bg-green-50 text-green-700 border border-green-200"
            }`}
          >
            {notice.message}
          </div>
        </div>
      )}
      {/* Header */}
      <div className="bg-white/80 backdrop-blur-sm shadow-sm border-b sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <button
                onClick={() => router.back()}
                className="p-2 hover:bg-slate-100 rounded-xl transition"
              >
                <ArrowLeft className="w-5 h-5 text-slate-600" />
              </button>
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  Post Management
                </h1>
                <p className="text-sm text-slate-500">View and manage post</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {editing ? (
                <>
                  <button
                    onClick={() => setEditing(false)}
                    className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-200 transition"
                  >
                    <X className="w-4 h-4" />
                    Cancel
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-xl hover:bg-green-700 transition disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    {saving ? "Saving..." : "Save"}
                  </button>
                </>
              ) : (
                <>
                  {post?.type === "offer" && (
                    <Link
                      href={`/verification?post=${post?.id || postId}`}
                      className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      Verify condition
                    </Link>
                  )}
                  <button
                    onClick={() => setEditing(true)}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition"
                  >
                    <Edit className="w-4 h-4" />
                    Edit Post
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Images */}
            {post.images && post.images.length > 0 && (
              <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
                <div className="p-4 border-b">
                  <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                    <Image className="w-5 h-5" />
                    Images ({post.images.length})
                  </h3>
                </div>
                <div className="p-4">
                  <div className="flex gap-3 overflow-x-auto pb-2">
                    {post.images.map((img, idx) => (
                      <div
                        key={idx}
                        className="flex-shrink-0 w-40 h-40 rounded-xl overflow-hidden cursor-pointer hover:opacity-90 transition"
                        onClick={() => setSelectedImage(img)}
                      >
                        <img
                          src={img}
                          alt={`Post image ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Post Details Card */}
            <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
              <div className="p-6">
                {/* Type & Category */}
                <div className="flex items-center gap-2 mb-4">
                  <span
                    className={`px-3 py-1 rounded-full text-sm font-medium ${
                      post.type === "need"
                        ? "bg-blue-100 text-blue-700"
                        : "bg-green-100 text-green-700"
                    }`}
                  >
                    {post.type === "need" ? "BUYING" : "SELLING"}
                  </span>
                  <span className="px-3 py-1 rounded-full text-sm bg-slate-100 text-slate-700">
                    {post.category}
                  </span>
                  {post.model && (
                    <span className="px-3 py-1 rounded-full text-sm bg-slate-100 text-slate-700">
                      {post.model}
                    </span>
                  )}

                  {/* Status Dropdown */}
                  <div className="relative ml-auto">
                    <select
                      value={formData.status}
                      onChange={(e) => handleStatusChange(e.target.value)}
                      className={`px-3 py-1 rounded-full text-sm font-medium border-0 cursor-pointer ${
                        post.status === "active"
                          ? "bg-green-100 text-green-700"
                          : post.status === "pending"
                            ? "bg-yellow-100 text-yellow-700"
                            : post.status === "completed"
                              ? "bg-blue-100 text-blue-700"
                              : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      <option value="active">Active</option>
                      <option value="pending">Pending</option>
                      <option value="completed">Completed</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                </div>

                {/* Title */}
                {editing ? (
                  <input
                    type="text"
                    value={formData.title}
                    onChange={(e) =>
                      setFormData({ ...formData, title: e.target.value })
                    }
                    className="w-full text-2xl font-bold border border-slate-300 rounded-xl px-4 py-3 mb-4 focus:ring-2 focus:ring-blue-500"
                  />
                ) : (
                  <h2 className="text-2xl font-bold text-slate-900 mb-4">
                    {post.title}
                  </h2>
                )}

                {/* Price */}
                {post.price > 0 && (
                  <div className="mb-4 p-4 bg-green-50 rounded-xl">
                    <div className="flex items-center gap-2">
                      <DollarSign className="w-6 h-6 text-green-600" />
                      <span className="text-3xl font-bold text-green-700">
                        {post.price.toFixed(2)} Birr
                      </span>
                    </div>
                  </div>
                )}

                {/* Description */}
                <div className="mb-4">
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Description
                  </label>
                  {editing ? (
                    <textarea
                      value={formData.description}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          description: e.target.value,
                        })
                      }
                      rows={8}
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500"
                    />
                  ) : (
                    <div className="p-4 bg-slate-50 rounded-xl text-slate-700 whitespace-pre-wrap">
                      {post.description}
                    </div>
                  )}
                </div>

                {/* Location */}
                <div className="flex items-center gap-2 p-4 bg-slate-50 rounded-xl mb-4">
                  <MapPin className="w-5 h-5 text-slate-400" />
                  {editing ? (
                    <input
                      type="text"
                      value={formData.location}
                      onChange={(e) =>
                        setFormData({ ...formData, location: e.target.value })
                      }
                      className="flex-1 border border-slate-300 rounded-lg px-3 py-1"
                      placeholder="Location"
                    />
                  ) : (
                    <span className="text-slate-700">
                      {post.location || "No location specified"}
                    </span>
                  )}
                </div>

                {/* Stats */}
                <div className="flex items-center gap-6 py-4 border-t">
                  <div className="flex items-center gap-2">
                    <Heart className="w-5 h-5 text-red-500" />
                    <span className="font-medium">
                      {post.likes_count || 0} likes
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-5 h-5 text-blue-500" />
                    <span className="font-medium">
                      {post.comments_count || 0} comments
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-500 ml-auto">
                    <Calendar className="w-5 h-5" />
                    <span>
                      {new Date(post.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Comments Section */}
            <div className="bg-white rounded-2xl shadow-sm">
              <div className="border-b px-6 py-4">
                <h3 className="font-semibold text-lg text-slate-900">
                  Comments ({comments.length})
                </h3>
              </div>
              <div className="p-6">
                {comments.length > 0 ? (
                  <div className="space-y-4">
                    {comments.map((comment) => (
                      <div
                        key={comment.id}
                        className="flex gap-3 p-4 bg-slate-50 rounded-xl cursor-pointer hover:bg-slate-100 transition"
                        onClick={() => router.push(`/comments/${comment.id}`)}
                      >
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white font-medium flex-shrink-0">
                          {comment.user?.display_name
                            ?.charAt(0)
                            .toUpperCase() || "U"}
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="font-medium">
                                  {comment.user?.display_name || "Unknown"}
                                </span>
                                <span className="text-slate-500 text-sm">
                                  {new Date(
                                    comment.created_at,
                                  ).toLocaleDateString()}
                                </span>
                              </div>
                              <p className="text-slate-700">
                                {comment.content}
                              </p>
                            </div>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setCommentToDelete(comment.id);
                              }}
                              className="p-2 hover:bg-red-100 text-red-600 rounded-lg transition ml-2 flex-shrink-0"
                              title="Delete comment"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8">
                    <MessageSquare className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500">No comments yet</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-1 space-y-6">
            {/* User Info */}
            <div className="bg-white rounded-2xl shadow-sm p-6">
              <h3 className="font-semibold text-slate-900 mb-4">Posted by</h3>
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white text-xl font-bold">
                  {post.user?.display_name?.charAt(0).toUpperCase() || "U"}
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">
                      {post.user?.display_name || "Unknown"}
                    </span>
                    {post.user?.verified && (
                      <CheckCircle className="w-4 h-4 text-green-500" />
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-sm text-slate-500">
                    <span>★ {post.user?.rating?.toFixed(1) || "0.0"}</span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => router.push(`/users/${post.user_id}`)}
                className="w-full mt-4 px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition"
              >
                View Profile
              </button>
            </div>

            {/* Quick Actions */}
            <div className="bg-white rounded-2xl shadow-sm p-6">
              <h3 className="font-semibold text-slate-900 mb-3">
                Quick Actions
              </h3>
              <div className="space-y-2">
                <button className="w-full flex items-center gap-3 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition text-left">
                  <Eye className="w-5 h-5 text-blue-600" />
                  <span>View on App</span>
                </button>
                <button className="w-full flex items-center gap-3 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition text-left">
                  <Share2 className="w-5 h-5 text-green-600" />
                  <span>Share Post</span>
                </button>
                <button className="w-full flex items-center gap-3 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition text-left">
                  <MessageSquare className="w-5 h-5 text-purple-600" />
                  <span>Contact User</span>
                </button>
              </div>
            </div>

            {/* Edit Form in Sidebar — same rules and order as the app */}
            {editing && (
              <div className="bg-white rounded-2xl shadow-sm p-6">
                <h3 className="font-semibold text-slate-900 mb-1">
                  Edit Details
                </h3>
                <p className="text-xs text-slate-500 mb-4">
                  Phone-only — Samsung or iPhone. {post.type === "offer" ? "Seller specs" : "Buyer preferences"}.
                </p>
                <div className="space-y-4">
                  {/* 1. Category */}
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Category <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={formData.category}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          category: e.target.value,
                          model: "",
                        })
                      }
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Select a brand</option>
                      {PHONE_CATEGORY_LABELS.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 2. Model */}
                  {(models.some((m) => m.brand === formData.category) ||
                    formData.model) && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">
                        Model
                      </label>
                      <select
                        value={formData.model}
                        onChange={(e) =>
                          setFormData({ ...formData, model: e.target.value })
                        }
                        className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">No model</option>
                        {formData.model &&
                          !models.some(
                            (m) =>
                              m.brand === formData.category &&
                              m.name === formData.model,
                          ) && (
                            <option value={formData.model}>
                              {formData.model}
                            </option>
                          )}
                        {models
                          .filter((m) => m.brand === formData.category)
                          .sort((a, b) => a.sort_order - b.sort_order)
                          .map((model) => (
                            <option key={model.id} value={model.name}>
                              {model.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}

                  {/* 3. Photos */}
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Photos {post.type === "offer" && <span className="text-red-500">*</span>}
                    </label>
                    <div className="space-y-3">
                      {formData.images.map((img, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-3 p-2 bg-slate-50 rounded-xl"
                        >
                          <img
                            src={img}
                            alt={`Preview ${idx + 1}`}
                            className="w-12 h-12 rounded-lg object-cover"
                          />
                          <div className="flex-1">
                            <p className="text-sm text-slate-600">
                              Image {idx + 1}
                            </p>
                          </div>
                          <button
                            onClick={() => handleRemoveImage(idx)}
                            className="p-2 hover:bg-red-100 text-red-600 rounded-lg transition"
                            title="Remove image"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                      <div className="border-2 border-dashed border-slate-300 rounded-xl p-4">
                        <input
                          type="file"
                          multiple
                          accept="image/*"
                          onChange={handleImageUpload}
                          disabled={uploadingImages}
                          className="hidden"
                          id="image-upload"
                        />
                        <label
                          htmlFor="image-upload"
                          className="flex flex-col items-center justify-center cursor-pointer"
                        >
                          {uploadingImages ? (
                            <div className="text-center">
                              <div className="animate-spin rounded-full h-8 w-8 border-4 border-blue-600 border-t-transparent mx-auto mb-2"></div>
                              <p className="text-sm text-slate-600">
                                Uploading...
                              </p>
                            </div>
                          ) : (
                            <>
                              <Image className="w-8 h-8 text-slate-400 mb-2" />
                              <p className="text-sm text-slate-600">
                                Click to add images
                              </p>
                              <p className="text-xs text-slate-500">
                                Multiple images allowed
                              </p>
                            </>
                          )}
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* 4. Phone specs — offer describes the phone, need describes the want */}
                  <div className="border-t pt-4">
                    <p className="text-sm font-semibold text-slate-800 mb-3">
                      {post.type === "offer" ? "Phone specs" : "What the buyer wants"}
                    </p>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Storage</label>
                        <select
                          value={post.type === "offer" ? formData.storage_gb : formData.want_storage_gb}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              ...(post.type === "offer"
                                ? { storage_gb: e.target.value }
                                : { want_storage_gb: e.target.value }),
                            })
                          }
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="">Select storage</option>
                          {STORAGE_OPTIONS.map((size) => (
                            <option key={size} value={size}>{size} GB</option>
                          ))}
                        </select>
                      </div>

                      {showsBatteryHealth(formData.category) && (
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">
                            {post.type === "offer" ? "Battery health" : "Minimum battery health"}
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="100"
                            value={post.type === "offer" ? formData.battery_health_pct : formData.want_battery_min_pct}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                ...(post.type === "offer"
                                  ? { battery_health_pct: e.target.value }
                                  : { want_battery_min_pct: e.target.value }),
                              })
                            }
                            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                            placeholder="e.g. 85"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          {post.type === "offer"
                            ? lockKindFor(formData.category) === "icloud"
                              ? "iCloud lock"
                              : "FRP lock"
                            : "Lock status"}
                        </label>
                        <select
                          value={post.type === "offer" ? formData.lock_status : formData.want_lock_status}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              ...(post.type === "offer"
                                ? { lock_status: e.target.value }
                                : { want_lock_status: e.target.value }),
                            })
                          }
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                        >
                          {post.type === "offer" ? (
                            LOCK_STATES.filter((s) =>
                              showsBatteryHealth(formData.category)
                                ? s.value !== "frp"
                                : s.value !== "icloud"
                            ).map((s) => (
                              <option key={s.value} value={s.value}>{s.label}</option>
                            ))
                          ) : (
                            WANT_LOCK_STATES.map((s) => (
                              <option key={s.value} value={s.value}>{s.label}</option>
                            ))
                          )}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Condition</label>
                        <select
                          value={post.type === "offer" ? formData.condition : formData.want_condition}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              ...(post.type === "offer"
                                ? { condition: e.target.value }
                                : { want_condition: e.target.value }),
                            })
                          }
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="">Select condition</option>
                          {(post.type === "offer" ? CONDITIONS : ["Any", ...CONDITIONS]).map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      </div>

                      {post.type === "offer" && (
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">IMEI (last 4 digits)</label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            value={formData.imei_last4}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                imei_last4: e.target.value.replace(/\D/g, "").slice(0, 4),
                              })
                            }
                            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                            placeholder="e.g. 4821"
                          />
                        </div>
                      )}

                      {post.type === "offer" && (
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Repair history</label>
                          <input
                            type="text"
                            value={formData.repair_history}
                            onChange={(e) =>
                              setFormData({ ...formData, repair_history: e.target.value })
                            }
                            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                            placeholder="e.g. Screen replaced"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Accessories</label>
                        <input
                          type="text"
                          value={post.type === "offer" ? formData.accessories : formData.want_accessories}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              ...(post.type === "offer"
                                ? { accessories: e.target.value }
                                : { want_accessories: e.target.value }),
                            })
                          }
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                          placeholder="e.g. Charger, case"
                        />
                      </div>

                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                          checked={post.type === "offer" ? formData.box_included : formData.want_box_included}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              ...(post.type === "offer"
                                ? { box_included: e.target.checked }
                                : { want_box_included: e.target.checked }),
                            })
                          }
                        />
                        <span className="text-sm text-slate-700">Original box included</span>
                      </label>
                    </div>
                  </div>

                  {/* 5. Price */}
                  <div className="border-t pt-4">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      {post.type === "offer" ? "Price (Birr)" : "Max budget (Birr)"} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      value={formData.price}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          price: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500"
                      min="0"
                      step="1"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Post ID */}
            <div className="bg-white rounded-2xl shadow-sm p-6">
              <h3 className="font-semibold text-slate-900 mb-3">
                Post Information
              </h3>
              <div className="space-y-3 text-sm">
                <div>
                  <label className="text-slate-500">Post ID</label>
                  <p className="font-mono text-xs bg-slate-50 p-2 rounded break-all">
                    {post.id}
                  </p>
                </div>
                <div>
                  <label className="text-slate-500">User ID</label>
                  <p className="font-mono text-xs bg-slate-50 p-2 rounded break-all">
                    {post.user_id}
                  </p>
                </div>
                <div>
                  <label className="text-slate-500">Created</label>
                  <p>{new Date(post.created_at).toLocaleString()}</p>
                </div>
                <div>
                  <label className="text-slate-500">Last Updated</label>
                  <p>{new Date(post.updated_at).toLocaleString()}</p>
                </div>
              </div>
            </div>

            {/* Delete Button */}
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="w-full flex items-center justify-center gap-2 p-4 bg-red-50 text-red-600 rounded-2xl hover:bg-red-100 transition"
            >
              <Trash2 className="w-5 h-5" />
              <span className="font-medium">Delete Post</span>
            </button>
          </div>
        </div>
      </div>

      {/* Image Modal */}
      {selectedImage && (
        <div
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedImage(null)}
        >
          <div className="max-w-4xl w-full">
            <img
              src={selectedImage}
              alt="Full size"
              className="w-full h-auto rounded-xl"
            />
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full">
            <div className="text-center">
              <div className="w-16 h-16 mx-auto mb-4 bg-red-100 rounded-full flex items-center justify-center">
                <Trash2 className="w-8 h-8 text-red-600" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">
                Delete Post?
              </h3>
              <p className="text-slate-600 mb-6">
                This will permanently delete this post and all comments. This
                action cannot be undone.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowDeleteConfirm(false)}
                  className="flex-1 px-4 py-2 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDelete}
                  disabled={saving}
                  className="flex-1 px-4 py-2 bg-red-600 text-white rounded-xl hover:bg-red-700 disabled:opacity-50"
                >
                  {saving ? "Deleting..." : "Delete"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Comment Confirmation Modal */}
      {commentToDelete && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full">
            <div className="text-center">
              <div className="w-16 h-16 mx-auto mb-4 bg-red-100 rounded-full flex items-center justify-center">
                <Trash2 className="w-8 h-8 text-red-600" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">
                Delete Comment?
              </h3>
              <p className="text-slate-600 mb-6">
                This will permanently delete this comment. This action cannot be
                undone.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setCommentToDelete(null)}
                  className="flex-1 px-4 py-2 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (commentToDelete) {
                      handleDeleteComment(commentToDelete);
                      setCommentToDelete(null);
                    }
                  }}
                  disabled={saving}
                  className="flex-1 px-4 py-2 bg-red-600 text-white rounded-xl hover:bg-red-700 disabled:opacity-50"
                >
                  {saving ? "Deleting..." : "Delete"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
