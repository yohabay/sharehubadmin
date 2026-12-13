'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { searchPlaces, reverseGeocode, type PlaceResult } from '@/lib/places';
import { CONDITIONS } from '@/lib/postSuggestions';
import {
  generatedTitle,
  isPhoneCategory,
  validatePhonePost,
  showsBatteryHealth,
  lockKindFor,
  STORAGE_OPTIONS,
  LOCK_STATES,
  PHONE_CATEGORY_LABELS,
} from '@/lib/phoneListingRules';
import { insertPostSafely } from '@/lib/postInsert';
import { findMatchesForUser, type MatchablePost, type PostMatch } from '@/lib/postMatch';
import { 
  ArrowLeft, User, MapPin, Calendar, Star, 
  CheckCircle, XCircle, MessageSquare, Heart,
  Settings, Trash2, Edit, Shield, Eye, EyeOff,
  Users, FileText, Save, X, RefreshCw,
  Crosshair, Loader2, Map as MapIcon, Phone, KeyRound, Mail,
  Plus, Send, ImagePlus
} from 'lucide-react';

interface UserProfile {
  id: string;
  display_name: string;
  bio: string;
  photo_url: string | null;
  location: string;
  phone: string | null;
  user_type: string;
  verified: boolean;
  rating: number;
  follower_count: number;
  following_count: number;
  post_count: number;
  is_admin: boolean;
  created_at: string;
}

interface Post {
  id: string;
  title: string;
  description: string;
  type: string;
  category: string;
  status: string;
  likes_count: number;
  comments_count: number;
  created_at: string;
}

interface PhoneModelRow {
  id: string;
  brand: string;
  name: string;
  enabled: boolean;
  sort_order: number;
}

const DEFAULT_POST_FORM = {
  type: 'need' as 'need' | 'offer',
  title: '',
  description: '',
  category: '',
  model: '',
  location: '',
  price: '',
  status: 'active' as 'active' | 'completed' | 'closed',
  condition: '',
  storage_gb: '',
  battery_health_pct: '',
  lock_status: 'unknown',
  imei_last4: '',
  repair_history: '',
  box_included: false,
  accessories: '',
  want_storage_gb: '',
  want_battery_min_pct: '',
  want_condition: 'Any',
  want_lock_status: 'any',
  want_box_included: false,
  want_accessories: '',
};

interface Activity {
  id: string;
  type: string;
  description: string;
  created_at: string;
}

interface ChatMessage {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  read: boolean;
  created_at: string;
}

interface Conversation {
  partnerId: string;
  partnerName: string;
  partnerPhoto: string | null;
  lastMessage: string;
  lastAt: string;
  unreadCount: number;
}

interface ReachOutMatch extends PostMatch {
  authorName: string;
  authorPhoto: string | null;
}

export default function UserDetailPage() {
  const params = useParams();
  const router = useRouter();
  const userId = params.id as string;
  
  const [user, setUser] = useState<UserProfile | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'posts' | 'messages' | 'activity'>('overview');
  const [editing, setEditing] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [notice, setNotice] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [locationSuggestions, setLocationSuggestions] = useState<PlaceResult[]>([]);
  const [locationSearching, setLocationSearching] = useState(false);
  const [locationLocating, setLocationLocating] = useState(false);
  const locationDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [formData, setFormData] = useState({
    display_name: '',
    bio: '',
    location: '',
    user_type: 'both',
    verified: false,
    is_admin: false,
    phone: '',
    photo_url: '',
  });
  const [accountEmail, setAccountEmail] = useState('');
  const [savedEmail, setSavedEmail] = useState('');
  const [hasAuthAccount, setHasAuthAccount] = useState<boolean | null>(null);
  const [emailError, setEmailError] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  const supabaseClient = supabase!;
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://fbmvuhcrvswbttbhioux.supabase.co';

  const [showCreatePost, setShowCreatePost] = useState(false);
  const [creatingPost, setCreatingPost] = useState(false);
  const [newPostFiles, setNewPostFiles] = useState<File[]>([]);
  const [newPost, setNewPost] = useState({ ...DEFAULT_POST_FORM });
  const [phoneModels, setPhoneModels] = useState<PhoneModelRow[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [selectedPartnerId, setSelectedPartnerId] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [pendingPartner, setPendingPartner] = useState<Conversation | null>(null);
  const [showMatchFinder, setShowMatchFinder] = useState(false);
  const [matchesLoading, setMatchesLoading] = useState(false);
  const [matchesError, setMatchesError] = useState('');
  const [reachOutMatches, setReachOutMatches] = useState<ReachOutMatch[]>([]);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const showNotice = (message: string, type: 'success' | 'error') => {
    setNotice({ message, type });
    window.setTimeout(() => setNotice(null), 3000);
  };

  useEffect(() => {
    if (userId) {
      setConversations([]);
      setSelectedPartnerId('');
      setMessages([]);
      setMessageText('');
      setPendingPartner(null);
      setShowMatchFinder(false);
      setReachOutMatches([]);
      setMatchesError('');
      fetchUser();
      fetchUserPosts();
      void supabaseClient
        .from('phone_models')
        .select('id, brand, name, enabled, sort_order')
        .order('sort_order', { ascending: true })
        .then(({ data }) => setPhoneModels(data || []));
    }
  }, [userId]);

  useEffect(() => {
    return () => {
      if (locationDebounceRef.current) clearTimeout(locationDebounceRef.current);
    };
  }, []);

  async function fetchUser(showSpinner = true) {
    if (showSpinner) setLoading(true);
    const { data } = await supabaseClient
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (data) {
      setUser(data);
      resetFormFromUser(data);
    }

    try {
      const emailRes = await fetch(`/api/admin/users?id=${encodeURIComponent(userId)}`, {
        cache: 'no-store',
      });
      if (emailRes.ok) {
        const emailPayload = await emailRes.json();
        const email = typeof emailPayload?.email === 'string' ? emailPayload.email : '';
        const isAdmin = emailPayload?.isAdmin === true;
        setAccountEmail(email);
        setSavedEmail(email);
        setHasAuthAccount(emailPayload?.hasAccount === true);
        setUser((prev) => (prev ? { ...prev, is_admin: isAdmin } : prev));
        setFormData((prev) => ({ ...prev, is_admin: isAdmin }));
        setEmailError('');
      } else {
        setHasAuthAccount(null);
        setEmailError(
          emailRes.status === 401 || emailRes.status === 403
            ? 'Sign in again to load the account email.'
            : 'Could not load the account email.'
        );
      }
    } catch {
      setHasAuthAccount(null);
      setEmailError('Could not load the account email.');
    }

    if (showSpinner) setLoading(false);
  }

  async function fetchUserPosts() {
    const { data } = await supabaseClient
      .from('posts')
      .select('id, title, description, type, category, status, likes_count, comments_count, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);
    
    if (data) setPosts(data);
  }

  const postPhotoPreviews = useMemo(
    () => newPostFiles.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [newPostFiles]
  );

  const selectedConversation =
    conversations.find((conversation) => conversation.partnerId === selectedPartnerId) ||
    (pendingPartner && pendingPartner.partnerId === selectedPartnerId ? pendingPartner : null);

  useEffect(() => {
    return () => {
      postPhotoPreviews.forEach((preview) => URL.revokeObjectURL(preview.url));
    };
  }, [postPhotoPreviews]);

  function openCreatePost() {
    setNewPost({ ...DEFAULT_POST_FORM });
    setNewPostFiles([]);
    setShowCreatePost(true);
  }

  function closeCreatePost() {
    setShowCreatePost(false);
    setNewPostFiles([]);
    setNewPost({ ...DEFAULT_POST_FORM });
  }

  async function handleCreatePost() {
    const price = parseFloat(newPost.price);
    const problem = validatePhonePost({
      title: newPost.title,
      category: newPost.category,
      isOffer: newPost.type === 'offer',
      hasPhoto: newPostFiles.length > 0,
      price,
    });
    if (problem) {
      showNotice(problem, 'error');
      return;
    }

    setCreatingPost(true);
    try {
      const imageUrls: string[] = [];
      for (const file of newPostFiles) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`;
        const { error: uploadError } = await supabaseClient.storage
          .from('post-images')
          .upload(path, file, { upsert: true });
        if (uploadError) throw new Error(uploadError.message || 'Photo upload failed');
        imageUrls.push(`${supabaseUrl}/storage/v1/object/public/post-images/${path}`);
      }

      const isOffer = newPost.type === 'offer';
      const accessories = (value: string) =>
        value.split(',').map(item => item.trim()).filter(Boolean);
      const numericOrNull = (value: string) => {
        const parsed = parseInt(value, 10);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
      };

      // Offer posts store what the phone actually is; need posts store what the
      // buyer wants. IMEI and repair history are never written for a need post.
      const postPayload: Record<string, unknown> = {
        user_id: userId,
        type: newPost.type,
        title: newPost.title.trim(),
        description: newPost.description.trim() || null,
        category: newPost.category.trim(),
        model: newPost.model.trim() || null,
        location: newPost.location.trim() || null,
        price,
        images: imageUrls.length > 0 ? imageUrls : null,
        status: newPost.status,
        condition: isOffer ? newPost.condition || null : null,
        storage_gb: isOffer
          ? numericOrNull(newPost.storage_gb)
          : numericOrNull(newPost.want_storage_gb),
        battery_health_pct:
          isOffer && showsBatteryHealth(newPost.category)
            ? numericOrNull(newPost.battery_health_pct)
            : null,
        lock_status: isOffer
          ? newPost.lock_status || 'unknown'
          : newPost.want_lock_status || 'any',
        box_included: isOffer ? newPost.box_included : newPost.want_box_included,
        accessories: isOffer
          ? accessories(newPost.accessories)
          : accessories(newPost.want_accessories),
        imei_last4: isOffer ? newPost.imei_last4.trim() || null : null,
        repair_history: isOffer ? newPost.repair_history.trim() || null : null,
        want_storage_gb: isOffer ? null : numericOrNull(newPost.want_storage_gb),
        want_battery_min_pct:
          !isOffer && showsBatteryHealth(newPost.category)
            ? numericOrNull(newPost.want_battery_min_pct)
            : null,
        want_condition: isOffer ? null : newPost.want_condition || 'Any',
        want_box_included: isOffer ? false : newPost.want_box_included,
        want_accessories: isOffer ? null : accessories(newPost.want_accessories),
      };

      const { data, error } = await insertPostSafely(supabaseClient, postPayload);
      if (error) throw error;

      if (data) setPosts((prev) => [data, ...prev]);
      showNotice('Post created', 'success');
      closeCreatePost();
    } catch (error: any) {
      showNotice(error?.message || 'Could not create post', 'error');
    } finally {
      setCreatingPost(false);
    }
  }

  const loadConversations = useCallback(async () => {
    if (!userId) return;

    const { data, error } = await supabaseClient
      .from('messages')
      .select('id, sender_id, receiver_id, content, read, created_at')
      .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
      .order('created_at', { ascending: false })
      .limit(500);

    if (error || !data) return;

    const partnerIds = Array.from(
      new Set(
        data
          .map((message) =>
            message.sender_id === userId ? message.receiver_id : message.sender_id
          )
          .filter((partnerId) => partnerId && partnerId !== userId)
      )
    );

    const profileMap = new Map<string, { display_name: string; photo_url: string | null }>();
    if (partnerIds.length > 0) {
      const { data: profileRows } = await supabaseClient
        .from('profiles')
        .select('id, display_name, photo_url')
        .in('id', partnerIds);

      (profileRows || []).forEach((profile) => profileMap.set(profile.id, profile));
    }

    const byPartner = new Map<string, Conversation>();
    for (const message of data) {
      const partnerId =
        message.sender_id === userId ? message.receiver_id : message.sender_id;
      if (!partnerId || partnerId === userId) continue;

      const profile = profileMap.get(partnerId);
      const existing = byPartner.get(partnerId);
      const isUnreadForUser = message.receiver_id === userId && !message.read;

      if (!existing) {
        byPartner.set(partnerId, {
          partnerId,
          partnerName: profile?.display_name || 'Unknown user',
          partnerPhoto: profile?.photo_url || null,
          lastMessage: message.content || '',
          lastAt: message.created_at,
          unreadCount: isUnreadForUser ? 1 : 0,
        });
      } else if (isUnreadForUser) {
        existing.unreadCount += 1;
      }
    }

    const nextConversations = Array.from(byPartner.values());
    setConversations(nextConversations);
    setSelectedPartnerId((previous) => previous || nextConversations[0]?.partnerId || '');
  }, [supabaseClient, userId]);

  const loadMessages = useCallback(async () => {
    if (!userId || !selectedPartnerId) {
      setMessages([]);
      return;
    }

    const { data, error } = await supabaseClient
      .from('messages')
      .select('*')
      .or(
        `and(sender_id.eq.${userId},receiver_id.eq.${selectedPartnerId}),and(sender_id.eq.${selectedPartnerId},receiver_id.eq.${userId})`
      )
      .order('created_at', { ascending: true });

    if (!error && data) setMessages(data);
  }, [selectedPartnerId, supabaseClient, userId]);

  async function loadReachOutMatches() {
    setMatchesLoading(true);
    setMatchesError('');

    try {
      const postFields =
        'id, user_id, type, title, description, category, model, location, price, status, created_at';
      const [ownResult, otherResult] = await Promise.all([
        supabaseClient
          .from('posts')
          .select(postFields)
          .eq('user_id', userId)
          .eq('status', 'active')
          .limit(100),
        supabaseClient
          .from('posts')
          .select(postFields)
          .eq('status', 'active')
          .neq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(500),
      ]);

      if (ownResult.error) throw ownResult.error;
      if (otherResult.error) throw otherResult.error;

      const matches = findMatchesForUser(
        (ownResult.data || []) as MatchablePost[],
        (otherResult.data || []) as MatchablePost[],
        30
      );

      const authorIds = Array.from(new Set(matches.map((match) => match.post.user_id)));
      const profileMap = new Map<string, { display_name: string; photo_url: string | null }>();
      if (authorIds.length > 0) {
        const { data: profileRows } = await supabaseClient
          .from('profiles')
          .select('id, display_name, photo_url')
          .in('id', authorIds);
        (profileRows || []).forEach((profile) => profileMap.set(profile.id, profile));
      }

      setReachOutMatches(
        matches.map((match) => {
          const profile = profileMap.get(match.post.user_id);
          return {
            ...match,
            authorName: profile?.display_name || 'Unknown user',
            authorPhoto: profile?.photo_url || null,
          };
        })
      );
    } catch (error: any) {
      setReachOutMatches([]);
      setMatchesError(error?.message || 'Could not load matching posts');
    } finally {
      setMatchesLoading(false);
    }
  }

  function openMatchFinder() {
    setShowMatchFinder(true);
    loadReachOutMatches();
  }

  function startMatchConversation(match: ReachOutMatch) {
    const partnerId = match.post.user_id;
    if (!partnerId || partnerId === userId) return;

    setPendingPartner({
      partnerId,
      partnerName: match.authorName,
      partnerPhoto: match.authorPhoto,
      lastMessage: '',
      lastAt: '',
      unreadCount: 0,
    });
    setSelectedPartnerId(partnerId);
    setMessages([]);
    setMessageText('');
    setShowMatchFinder(false);
  }

  useEffect(() => {
    if (activeTab !== 'messages') return;
    let active = true;
    setConversationsLoading(true);
    setMessagesLoading(true);
    Promise.all([loadConversations(), loadMessages()]).finally(() => {
      if (active) {
        setConversationsLoading(false);
        setMessagesLoading(false);
      }
    });
    const timer = setInterval(() => {
      loadConversations();
      loadMessages();
    }, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [activeTab, loadConversations, loadMessages]);

  useEffect(() => {
    if (activeTab === 'messages') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activeTab, selectedPartnerId]);

  async function handleSendMessage() {
    if (!selectedPartnerId) {
      showNotice('Select a conversation first', 'error');
      return;
    }
    if (!messageText.trim()) {
      showNotice('Type a message first', 'error');
      return;
    }

    setSendingMessage(true);
    try {
      const { error } = await supabaseClient.from('messages').insert({
        sender_id: userId,
        receiver_id: selectedPartnerId,
        content: messageText.trim(),
        read: false,
      });

      if (error) throw error;

      setMessageText('');
      await Promise.all([loadMessages(), loadConversations()]);
    } catch (error: any) {
      showNotice(error?.message || 'Could not send message', 'error');
    } finally {
      setSendingMessage(false);
    }
  }

  function resetFormFromUser(profile: UserProfile) {
    setFormData({
      display_name: profile.display_name || '',
      bio: profile.bio || '',
      location: profile.location || '',
      user_type: profile.user_type || 'both',
      verified: profile.verified || false,
      is_admin: profile.is_admin || false,
      phone: profile.phone || '',
      photo_url: profile.photo_url || '',
    });
  }

  function cancelEditing() {
    if (user) resetFormFromUser(user);
    setAccountEmail(savedEmail);
    setNewPassword('');
    setShowNewPassword(false);
    if (locationDebounceRef.current) clearTimeout(locationDebounceRef.current);
    setLocationSuggestions([]);
    setLocationSearching(false);
    setEditing(false);
  }

  // Same place search / GPS picker used by the post wizard and the app.
  function handleLocationChange(value: string) {
    setFormData((prev) => ({ ...prev, location: value }));
    if (locationDebounceRef.current) clearTimeout(locationDebounceRef.current);

    if (value.trim().length < 3) {
      setLocationSuggestions([]);
      setLocationSearching(false);
      return;
    }

    setLocationSearching(true);
    locationDebounceRef.current = setTimeout(async () => {
      const results = await searchPlaces(value);
      setLocationSuggestions(results);
      setLocationSearching(false);
    }, 450);
  }

  function handleSelectLocation(place: PlaceResult) {
    if (locationDebounceRef.current) clearTimeout(locationDebounceRef.current);
    setFormData((prev) => ({ ...prev, location: place.name }));
    setLocationSuggestions([]);
    setLocationSearching(false);
  }

  function handleUseCurrentLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showNotice('Could not get your location. Enable location access and try again.', 'error');
      return;
    }

    setLocationLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const place = await reverseGeocode(position.coords.latitude, position.coords.longitude);
        setLocationLocating(false);
        if (!place) {
          showNotice('Could not get your location. Enable location access and try again.', 'error');
          return;
        }
        handleSelectLocation(place);
      },
      () => {
        setLocationLocating(false);
        showNotice('Could not get your location. Enable location access and try again.', 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleSave() {
    const displayName = formData.display_name.trim();
    const email = accountEmail.trim().toLowerCase();
    const emailChanged = email !== savedEmail.trim().toLowerCase();

    if (!displayName) {
      showNotice("Display name can't be empty", 'error');
      return;
    }
    if (emailChanged && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showNotice('Enter a valid email address', 'error');
      return;
    }
    if (newPassword && newPassword.length < 6) {
      showNotice('New password must be at least 6 characters', 'error');
      return;
    }

    setSaving(true);
    try {
      // Email and password live in Supabase Auth, not in the profiles table.
      if (emailChanged || newPassword) {
        const payload: { id: string; email?: string; password?: string } = { id: userId };
        if (emailChanged) payload.email = email;
        if (newPassword) payload.password = newPassword;

        const res = await fetch('/api/admin/users', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const result = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(result?.message || 'Could not update the account');
      }

      const { error } = await supabaseClient
        .from('profiles')
        .update({
          display_name: displayName,
          bio: formData.bio,
          location: formData.location,
          user_type: formData.user_type,
          phone: formData.phone,
          photo_url: formData.photo_url.trim() || null,
        })
        .eq('id', userId);

      if (error) throw error;

      if (locationDebounceRef.current) clearTimeout(locationDebounceRef.current);
      setLocationSuggestions([]);
      setLocationSearching(false);
      setAccountEmail(email);
      setSavedEmail(email);
      setNewPassword('');
      setShowNewPassword(false);
      setEditing(false);
      showNotice('Profile updated', 'success');
      await fetchUser(false);
    } catch (error: any) {
      showNotice(error?.message || 'Could not save changes', 'error');
    } finally {
      setSaving(false);
    }
  }

  // Trust fields are trigger-protected: a direct write always fails. Send the
  // admin to the verification queue, which records the actor and the reason.
  function handleVerifyToggle() {
    router.push('/verification?tab=sellers');
  }

  async function handleAdminToggle() {
    if (hasAuthAccount === false) {
      showNotice('This seeded profile has no login account, so admin access cannot be changed.', 'error');
      return;
    }

    const newAdmin = !formData.is_admin;
    setFormData({ ...formData, is_admin: newAdmin });

    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: userId, isAdmin: newAdmin }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result?.message || 'Could not update admin access');

      if (user) setUser({ ...user, is_admin: newAdmin });
      showNotice(newAdmin ? 'Admin access granted' : 'Admin access removed', 'success');
    } catch (error: any) {
      setFormData({ ...formData, is_admin: !newAdmin });
      showNotice(error?.message || 'Could not update admin access', 'error');
    }
  }

  async function handleResetPassword() {
    if (hasAuthAccount === false) {
      showNotice('This seeded profile has no login account to reset.', 'error');
      return;
    }
    if (
      !window.confirm(
        `Reset ${user?.display_name || 'this user'}'s password to 123456? They will need to sign in again with the new password.`
      )
    ) {
      return;
    }

    setResettingPassword(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: userId, password: '123456' }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.message || 'Could not reset password');
      showNotice('Password reset to 123456', 'success');
    } catch (error: any) {
      showNotice(error?.message || 'Could not reset password', 'error');
    } finally {
      setResettingPassword(false);
    }
  }

  async function handleDelete() {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/users?id=${encodeURIComponent(userId)}`, {
        method: 'DELETE',
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.message || 'Could not delete user');
      router.push('/?tab=users');
    } catch (error: any) {
      showNotice(error?.message || 'Could not delete user', 'error');
      setShowDeleteConfirm(false);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-4 border-blue-600 border-t-transparent mx-auto mb-4"></div>
          <p className="text-slate-600">Loading user...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-24 h-24 mx-auto mb-4 rounded-full bg-slate-200 flex items-center justify-center">
            <User className="w-12 h-12 text-slate-400" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900">User not found</h2>
          <button 
            onClick={() => router.push('/?tab=users')}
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
      {/* Header */}
      <div className="bg-white/80 backdrop-blur-sm shadow-sm border-b sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <button 
                onClick={() => router.push('/?tab=users')}
                aria-label="Back to users"
                className="p-2 hover:bg-slate-100 rounded-xl transition"
              >
                <ArrowLeft className="w-5 h-5 text-slate-600" />
              </button>
              <div>
                <h1 className="text-xl font-bold text-slate-900">User Management</h1>
                <p className="text-sm text-slate-500">View and manage user profile</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {editing ? (
                <>
                  <button
                    onClick={cancelEditing}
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
                    {saving ? 'Saving...' : 'Save Changes'}
                  </button>
                </>
              ) : (
                <button
                  onClick={() => setEditing(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition"
                >
                  <Edit className="w-4 h-4" />
                  Edit Profile
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column - Profile Card */}
          <div className="lg:col-span-1 space-y-6">
            {/* Profile Avatar */}
            <div className="bg-white rounded-2xl shadow-sm p-6">
              <div className="text-center">
                <div className="relative inline-block">
                  <div className="w-28 h-28 mx-auto rounded-2xl bg-gradient-to-br from-blue-500 via-purple-500 to-pink-500 flex items-center justify-center text-white text-4xl font-bold shadow-lg">
                    {user.photo_url ? (
                      <img src={user.photo_url} alt={user.display_name} className="w-full h-full rounded-2xl object-cover" />
                    ) : (
                      user.display_name?.charAt(0).toUpperCase() || 'U'
                    )}
                  </div>
                  {user.verified && (
                    <div className="absolute -bottom-2 -right-2 w-8 h-8 bg-green-500 rounded-full flex items-center justify-center border-4 border-white">
                      <CheckCircle className="w-5 h-5 text-white" />
                    </div>
                  )}
                </div>
                
                <h2 className="mt-4 text-xl font-bold text-slate-900">{user.display_name}</h2>
                
                <div className="flex items-center justify-center gap-2 mt-2">
                  {user.is_admin && (
                    <span className="flex items-center gap-1 bg-purple-100 text-purple-700 px-3 py-1 rounded-full text-sm font-medium">
                      <Shield className="w-4 h-4" /> Administrator
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-center gap-4 mt-6">
                  <div className="text-center">
                    <div className="text-2xl font-bold text-slate-900">{posts.length}</div>
                    <div className="text-xs text-slate-500">Posts</div>
                  </div>
                  <div className="w-px h-10 bg-slate-200"></div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-slate-900">{user.follower_count || 0}</div>
                    <div className="text-xs text-slate-500">Followers</div>
                  </div>
                  <div className="w-px h-10 bg-slate-200"></div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-slate-900">{user.following_count || 0}</div>
                    <div className="text-xs text-slate-500">Following</div>
                  </div>
                </div>

                <div className="mt-4 p-3 bg-amber-50 rounded-xl">
                  <div className="flex items-center justify-center gap-2">
                    <Star className="w-5 h-5 text-amber-500 fill-amber-500" />
                    <span className="font-bold text-amber-700">{user.rating?.toFixed(1) || '0.0'}</span>
                    <span className="text-amber-600">rating</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Admin Actions */}
            <div className="bg-white rounded-2xl shadow-sm p-6">
              <h3 className="font-semibold text-slate-900 mb-4">Admin Controls</h3>
              <div className="space-y-3">
                <button
                  onClick={handleVerifyToggle}
                  className="w-full flex items-center justify-between p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition"
                  title="Verification is managed in the queue, with an audit trail"
                >
                  <div className="flex items-center gap-3">
                    {formData.verified ? (
                      <CheckCircle className="w-5 h-5 text-green-600" />
                    ) : (
                      <XCircle className="w-5 h-5 text-slate-400" />
                    )}
                    <span className="font-medium">Verified Account</span>
                  </div>
                  <span className={`px-3 py-1 rounded-full text-sm ${formData.verified ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-600'}`}>
                    {formData.verified ? 'Yes' : 'No'}
                  </span>
                </button>

                <button
                  onClick={handleAdminToggle}
                  className="w-full flex items-center justify-between p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition"
                >
                  <div className="flex items-center gap-3">
                    <Shield className={`w-5 h-5 ${formData.is_admin ? 'text-purple-600' : 'text-slate-400'}`} />
                    <span className="font-medium">Admin Access</span>
                  </div>
                  <span className={`px-3 py-1 rounded-full text-sm ${formData.is_admin ? 'bg-purple-100 text-purple-700' : 'bg-slate-200 text-slate-600'}`}>
                    {formData.is_admin ? 'Admin' : 'User'}
                  </span>
                </button>

                <button
                  onClick={handleResetPassword}
                  disabled={resettingPassword || hasAuthAccount === false}
                  title={hasAuthAccount === false ? 'This seeded profile has no login account' : undefined}
                  className="w-full flex items-center justify-between p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition disabled:opacity-60"
                >
                  <div className="flex items-center gap-3">
                    <KeyRound className={`w-5 h-5 ${resettingPassword ? 'text-amber-500' : 'text-amber-600'}`} />
                    <span className="font-medium">
                      {hasAuthAccount === false ? 'No Login Account' : 'Reset Password'}
                    </span>
                  </div>
                  {resettingPassword ? (
                    <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                  ) : (
                    <span className="px-3 py-1 rounded-full text-sm bg-amber-100 text-amber-700">
                      {hasAuthAccount === false ? 'N/A' : '123456'}
                    </span>
                  )}
                </button>

                <hr className="my-3" />

                <button
                  onClick={() => setShowDeleteConfirm(true)}
                  className="w-full flex items-center justify-center gap-2 p-3 bg-red-50 text-red-600 rounded-xl hover:bg-red-100 transition"
                >
                  <Trash2 className="w-5 h-5" />
                  <span className="font-medium">Delete User</span>
                </button>
              </div>
            </div>

            {/* User Info */}
            <div className="bg-white rounded-2xl shadow-sm p-6">
              <h3 className="font-semibold text-slate-900 mb-4">Information</h3>
              <div className="space-y-4">
                <div>
                  <label className="text-sm text-slate-500">Location</label>
                  <div className="flex items-center gap-2 mt-1">
                    <MapPin className="w-4 h-4 text-slate-400" />
                    <span>{user.location || 'Not specified'}</span>
                  </div>
                </div>
                <div>
                  <label className="text-sm text-slate-500">Phone</label>
                  <div className="flex items-center gap-2 mt-1">
                    <Phone className="w-4 h-4 text-slate-400" />
                    <span>{user.phone || 'Not specified'}</span>
                  </div>
                </div>
                <div>
                  <label className="text-sm text-slate-500">Email</label>
                  <div className="flex items-center gap-2 mt-1 break-all">
                    <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>
                      {emailError
                        ? emailError
                        : savedEmail ||
                          (hasAuthAccount === false
                            ? 'No login account (seeded profile)'
                            : hasAuthAccount === true
                              ? 'No email on this account'
                              : 'Loading...')}
                    </span>
                  </div>
                </div>
                <div>
                  <label className="text-sm text-slate-500">Member Since</label>
                  <div className="flex items-center gap-2 mt-1">
                    <Calendar className="w-4 h-4 text-slate-400" />
                    <span>{user.created_at ? new Date(user.created_at).toLocaleDateString() : 'Unknown'}</span>
                  </div>
                </div>
                <div>
                  <label className="text-sm text-slate-500">User Type</label>
                  <div className="mt-1">
                    <span className={`px-3 py-1 rounded-full text-sm font-medium ${
                      user.user_type === 'both' ? 'bg-purple-100 text-purple-700' :
                      user.user_type === 'needs' ? 'bg-blue-100 text-blue-700' :
                      'bg-green-100 text-green-700'
                    }`}>
                      {user.user_type === 'both' ? 'Needs & Offers' : 
                       user.user_type === 'needs' ? 'Needs' : 'Offers'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column - Main Content */}
          <div className="lg:col-span-2">
            {/* Tabs */}
            <div className="bg-white rounded-2xl shadow-sm mb-6">
              <div className="border-b">
                <nav className="flex px-4">
                  {[
                    { id: 'overview', label: 'Overview' },
                    { id: 'posts', label: 'Posts' },
                    { id: 'messages', label: 'Messages' },
                    { id: 'activity', label: 'Activity' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as typeof activeTab)}
                      className={`px-4 py-4 font-medium border-b-2 transition ${
                        activeTab === tab.id
                          ? 'border-blue-600 text-blue-600'
                          : 'border-transparent text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </nav>
              </div>

              <div className="p-6">
                {activeTab === 'overview' && (
                  <div className="space-y-6">
                    {/* Bio */}
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">Bio</label>
                      {editing ? (
                        <textarea
                          value={formData.bio}
                          onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                          rows={4}
                          className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          placeholder="Write a bio..."
                        />
                      ) : (
                        <div className="p-4 bg-slate-50 rounded-xl text-slate-700">
                          {user.bio || 'No bio available'}
                        </div>
                      )}
                    </div>

                    {/* Edit Form */}
                    {editing && (
                      <div className="space-y-4 pt-4 border-t">
                        <h4 className="font-semibold text-slate-900">Edit Information</h4>
                        
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-2">Display Name</label>
                          <input
                            type="text"
                            value={formData.display_name}
                            onChange={(e) => setFormData({ ...formData, display_name: e.target.value })}
                            className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          />
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-2">Email</label>
                          <input
                            type="email"
                            value={accountEmail}
                            onChange={(e) => setAccountEmail(e.target.value)}
                            disabled={hasAuthAccount === false}
                            className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-400"
                            placeholder={savedEmail || 'No login account'}
                          />
                          <p className="mt-1 text-xs text-slate-400">
                            {hasAuthAccount === false
                              ? 'This seeded profile has no login account, so it has no email or password to edit.'
                              : emailError || 'Changes the email used to sign in to the mobile app.'}
                          </p>
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-2">New Password</label>
                          <div className="relative">
                            <input
                              type={showNewPassword ? 'text' : 'password'}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              disabled={hasAuthAccount === false}
                              className="w-full border border-slate-300 rounded-xl px-4 pr-12 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-slate-50"
                              placeholder={
                                hasAuthAccount === false
                                  ? 'No login account'
                                  : 'Leave blank to keep current password'
                              }
                              autoComplete="new-password"
                            />
                            <button
                              type="button"
                              onClick={() => setShowNewPassword((prev) => !prev)}
                              disabled={hasAuthAccount === false}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 disabled:opacity-40"
                              title={showNewPassword ? 'Hide password' : 'Show password'}
                            >
                              {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-2">Location</label>
                          <div className="relative">
                            <MapPin className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 w-4 h-4 text-slate-400" />
                            <input
                              type="text"
                              value={formData.location}
                              onChange={(e) => handleLocationChange(e.target.value)}
                              className="w-full border border-slate-300 rounded-xl pl-10 pr-10 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                              placeholder="Search area, e.g. Bole, Addis Ababa"
                              autoComplete="off"
                            />
                            {locationSearching ? (
                              <Loader2 className="pointer-events-none absolute right-3 top-1/2 z-10 -translate-y-1/2 w-4 h-4 text-blue-600 animate-spin" />
                            ) : formData.location ? (
                              <button
                                type="button"
                                onClick={() => handleLocationChange('')}
                                className="absolute right-2.5 top-1/2 z-10 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:text-slate-700"
                                aria-label="Clear location"
                              >
                                <X size={16} />
                              </button>
                            ) : (
                              <MapIcon
                                className="pointer-events-none absolute right-3 top-1/2 z-10 -translate-y-1/2 w-4 h-4 text-slate-400"
                                aria-hidden
                              />
                            )}

                            {locationSuggestions.length > 0 && (
                              <div className="absolute z-20 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                                {locationSuggestions.map((place, index) => (
                                  <button
                                    key={`${place.name}-${index}`}
                                    type="button"
                                    onClick={() => handleSelectLocation(place)}
                                    className="w-full flex items-start gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 border-b border-slate-100 last:border-0"
                                  >
                                    <MapPin size={16} className="mt-0.5 shrink-0 text-blue-600" />
                                    <span className="line-clamp-2">{place.name}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="mt-2 flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={handleUseCurrentLocation}
                              disabled={locationLocating}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50"
                            >
                              {locationLocating ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <Crosshair size={14} />
                              )}
                              {locationLocating ? 'Getting your locationâ€¦' : 'Use my current location'}
                            </button>
                            <span className="text-xs text-slate-400">
                              Type 3+ letters and pick a suggestion
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-2">User Type</label>
                          <select
                            value={formData.user_type}
                            onChange={(e) => setFormData({ ...formData, user_type: e.target.value })}
                            className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          >
                            <option value="both">Both (Needs & Offers)</option>
                            <option value="needs">Needs Only</option>
                            <option value="offers">Offers Only</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-2">Phone</label>
                          <input
                            type="text"
                            value={formData.phone}
                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                            className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                            placeholder="Phone number"
                          />
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-2">Profile Photo URL</label>
                          <div className="flex items-center gap-3">
                            {formData.photo_url ? (
                              <img
                                src={formData.photo_url}
                                alt="Profile preview"
                                className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                                <User className="w-6 h-6 text-slate-400" />
                              </div>
                            )}
                            <input
                              type="url"
                              value={formData.photo_url}
                              onChange={(e) => setFormData({ ...formData, photo_url: e.target.value })}
                              className="flex-1 border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                              placeholder="https://..."
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* User ID */}
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">User ID</label>
                      <p className="text-slate-500 text-sm font-mono bg-slate-100 p-3 rounded-xl break-all">{user.id}</p>
                    </div>
                  </div>
                )}

                {activeTab === 'posts' && (
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <p className="text-sm text-slate-500">
                        {posts.length} {posts.length === 1 ? 'post' : 'posts'}
                      </p>
                      <button
                        onClick={openCreatePost}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition"
                      >
                        <Plus className="w-4 h-4" />
                        Create Post
                      </button>
                    </div>

                    {posts.length > 0 ? (
                      <div className="grid gap-4">
                        {posts.map((post) => (
                          <div
                            key={post.id}
                            className="p-4 border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer transition"
                            onClick={() => router.push(`/posts/${post.id}`)}
                          >
                            <div className="flex items-start justify-between">
                              <div className="flex-1">
                                <div className="flex items-center gap-2 mb-2">
                                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                                    post.type === 'need' ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'
                                  }`}>
                                    {post.type === 'need' ? 'Buy' : 'Sell'}
                                  </span>
                                  <span className="px-2 py-0.5 rounded text-xs bg-slate-100 text-slate-700">
                                    {post.category || 'Uncategorized'}
                                  </span>
                                  <span className={`px-2 py-0.5 rounded text-xs ${
                                    post.status === 'active' ? 'bg-green-100 text-green-700' :
                                    post.status === 'pending' ? 'bg-yellow-100 text-yellow-700' :
                                    'bg-slate-100 text-slate-700'
                                  }`}>
                                    {post.status}
                                  </span>
                                </div>
                                <h4 className="font-semibold text-slate-900">{post.title}</h4>
                                <p className="text-slate-500 text-sm mt-1 line-clamp-2">{post.description}</p>
                              </div>
                              <div className="flex items-center gap-4 text-sm text-slate-500 ml-4">
                                <span className="flex items-center gap-1">
                                  <Heart className="w-4 h-4" /> {post.likes_count || 0}
                                </span>
                                <span className="flex items-center gap-1">
                                  <MessageSquare className="w-4 h-4" /> {post.comments_count || 0}
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-12">
                        <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                        <p className="text-slate-500 mb-4">No posts yet</p>
                        <button
                          onClick={openCreatePost}
                          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition"
                        >
                          <Plus className="w-4 h-4" />
                          Create First Post
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'messages' && (
                  <div>
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <div>
                        <h3 className="text-lg font-bold text-slate-900">
                          Messages for {user.display_name}
                        </h3>
                        <p className="text-sm text-slate-500 mt-1">
                          See everyone who messaged this user and reply as {user.display_name}.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="px-3 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                          {conversations.length}{' '}
                          {conversations.length === 1 ? 'conversation' : 'conversations'}
                        </span>
                        <button
                          onClick={openMatchFinder}
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
                        >
                          <Plus className="w-4 h-4" />
                          New message
                        </button>
                      </div>
                    </div>

                    {conversationsLoading && conversations.length === 0 && !pendingPartner ? (
                      <div className="text-center py-12">
                        <Loader2 className="w-8 h-8 text-slate-300 mx-auto mb-3 animate-spin" />
                        <p className="text-slate-500">Loading conversations...</p>
                      </div>
                    ) : conversations.length === 0 && !pendingPartner ? (
                      <div className="text-center py-12">
                        <MessageSquare className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                        <p className="text-slate-500">
                          No messages for {user.display_name} yet.
                        </p>
                        <p className="text-xs text-slate-400 mt-1">
                          Start one with New message to reach someone from their matching posts.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4">
                        <div className="border border-slate-200 rounded-2xl bg-white overflow-hidden">
                          <div className="px-4 py-3 border-b bg-slate-50">
                            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                              Conversations
                            </p>
                          </div>
                          <div className="max-h-96 lg:max-h-[28rem] overflow-y-auto">
                            {conversations.length === 0 ? (
                              <p className="px-4 py-6 text-center text-xs text-slate-400">
                                No existing conversations yet.
                              </p>
                            ) : (
                              conversations.map((conversation) => {
                                const isSelected = conversation.partnerId === selectedPartnerId;
                                return (
                                  <button
                                    key={conversation.partnerId}
                                    onClick={() => {
                                      setPendingPartner(null);
                                      setSelectedPartnerId(conversation.partnerId);
                                      setMessages([]);
                                      setMessageText('');
                                    }}
                                  className={`w-full text-left px-4 py-3 border-b border-slate-100 transition ${
                                    isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-white font-semibold overflow-hidden flex-shrink-0">
                                      {conversation.partnerPhoto ? (
                                        <img
                                          src={conversation.partnerPhoto}
                                          alt={conversation.partnerName}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        conversation.partnerName.charAt(0).toUpperCase() || '?'
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-medium text-slate-800 truncate">
                                          {conversation.partnerName}
                                        </span>
                                        {conversation.unreadCount > 0 && (
                                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center flex-shrink-0">
                                            {conversation.unreadCount}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-xs text-slate-500 truncate mt-0.5">
                                        {conversation.lastMessage || 'No messages yet'}
                                      </p>
                                    </div>
                                  </div>
                                </button>
                              );
                            }))}
                          </div>
                        </div>

                        <div className="border border-slate-200 rounded-2xl bg-slate-50 p-4 flex flex-col min-h-[28rem]">
                          {selectedConversation ? (
                            <>
                              <div className="flex items-center gap-3 pb-3 border-b border-slate-200">
                                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-white font-semibold overflow-hidden flex-shrink-0">
                                  {selectedConversation.partnerPhoto ? (
                                    <img
                                      src={selectedConversation.partnerPhoto}
                                      alt={selectedConversation.partnerName}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    selectedConversation.partnerName.charAt(0).toUpperCase() || '?'
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="font-semibold text-slate-900 truncate">
                                    {selectedConversation.partnerName}
                                  </p>
                                  <p className="text-xs text-slate-500">
                                    {conversations.some(
                                      (conversation) =>
                                        conversation.partnerId === selectedConversation.partnerId
                                    )
                                      ? `Conversation with ${user.display_name}`
                                      : `New conversation with ${user.display_name}`}
                                  </p>
                                </div>
                                {selectedConversation.unreadCount > 0 && (
                                  <span className="px-2.5 py-1 rounded-full bg-blue-100 text-blue-700 text-xs font-medium">
                                    {selectedConversation.unreadCount} unread
                                  </span>
                                )}
                              </div>

                              <div className="flex-1 h-80 overflow-y-auto flex flex-col gap-3 py-4 pr-1">
                                {messagesLoading && messages.length === 0 ? (
                                  <div className="flex-1 flex items-center justify-center">
                                    <Loader2 className="w-6 h-6 text-slate-400 animate-spin" />
                                  </div>
                                ) : messages.length === 0 ? (
                                  <div className="flex-1 flex flex-col items-center justify-center text-center">
                                    <MessageSquare className="w-10 h-10 text-slate-300 mb-2" />
                                    <p className="text-slate-500 text-sm">
                                      No messages in this conversation yet.
                                    </p>
                                  </div>
                                ) : (
                                  messages.map((message) => {
                                    const isFromUser = message.sender_id === userId;
                                    return (
                                      <div
                                        key={message.id}
                                        className={`flex ${
                                          isFromUser ? 'justify-end' : 'justify-start'
                                        }`}
                                      >
                                        <div className="max-w-[80%]">
                                          {!isFromUser && (
                                            <p className="text-[10px] font-medium text-slate-500 mb-1 ml-1">
                                              {selectedConversation.partnerName}
                                            </p>
                                          )}
                                          <div
                                            className={`rounded-2xl px-4 py-2 text-sm shadow-sm ${
                                              isFromUser
                                                ? 'bg-blue-600 text-white rounded-br-md'
                                                : 'bg-white border border-slate-200 text-slate-700 rounded-bl-md'
                                            }`}
                                          >
                                            <p className="whitespace-pre-wrap break-words">
                                              {message.content}
                                            </p>
                                            <p
                                              className={`text-[10px] mt-1 text-right ${
                                                isFromUser ? 'text-blue-100' : 'text-slate-400'
                                              }`}
                                            >
                                              {new Date(message.created_at).toLocaleString()}
                                            </p>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })
                                )}
                                <div ref={messagesEndRef} />
                              </div>

                              <div className="flex gap-2 pt-3 border-t border-slate-200">
                                <input
                                  type="text"
                                  value={messageText}
                                  onChange={(e) => setMessageText(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                      e.preventDefault();
                                      handleSendMessage();
                                    }
                                  }}
                                  placeholder={`${
                                    conversations.some(
                                      (conversation) =>
                                        conversation.partnerId === selectedConversation.partnerId
                                    )
                                      ? 'Reply'
                                      : 'Write'
                                  } as ${user.display_name}...`}
                                  className="flex-1 border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                />
                                <button
                                  onClick={handleSendMessage}
                                  disabled={sendingMessage || !messageText.trim()}
                                  className="inline-flex items-center gap-2 px-5 py-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50"
                                >
                                  {sendingMessage ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Send className="w-4 h-4" />
                                  )}
                                  Send
                                </button>
                              </div>
                            </>
                          ) : (
                            <div className="flex-1 flex flex-col items-center justify-center text-center">
                              <MessageSquare className="w-10 h-10 text-slate-300 mb-2" />
                              <p className="text-slate-500 text-sm">
                                Select a conversation to see the messages.
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'activity' && (
                  <div className="text-center py-12">
                    <RefreshCw className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500">Activity log coming soon</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {showMatchFinder && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Matching posts"
            className="w-full max-w-2xl max-h-[85vh] bg-white rounded-2xl shadow-xl flex flex-col"
          >
            <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200">
              <div>
                <h3 className="text-lg font-bold text-slate-900">New message</h3>
                <p className="text-sm text-slate-500 mt-1">
                  Matching posts for {user.display_name}
                </p>
              </div>
              <button
                onClick={() => setShowMatchFinder(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Close matching posts"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              {matchesLoading ? (
                <div className="text-center py-10">
                  <Loader2 className="w-8 h-8 text-slate-300 mx-auto mb-3 animate-spin" />
                  <p className="text-slate-500 text-sm">Finding matching posts...</p>
                </div>
              ) : matchesError ? (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {matchesError}
                </div>
              ) : reachOutMatches.length === 0 ? (
                <div className="text-center py-10">
                  <MessageSquare className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <p className="text-slate-500 text-sm">No matching posts found.</p>
                  <p className="text-xs text-slate-400 mt-1">
                    {user.display_name} needs an active buy or sell post that matches someone else&apos;s post.
                  </p>
                </div>
              ) : (
                <>
                  <p className="text-xs text-slate-500 mb-3">
                    {reachOutMatches.length}{' '}
                    {reachOutMatches.length === 1 ? 'matching post' : 'matching posts'} using the
                    mobile app match rules. Pick someone to message as {user.display_name}.
                  </p>
                  <div className="space-y-3">
                    {reachOutMatches.map((match) => {
                      const hasConversation = conversations.some(
                        (conversation) => conversation.partnerId === match.post.user_id
                      );
                      return (
                        <div
                          key={match.post.id}
                          className="flex items-start gap-3 p-3 border border-slate-200 rounded-xl bg-white"
                        >
                          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-white font-semibold overflow-hidden flex-shrink-0">
                            {match.authorPhoto ? (
                              <img
                                src={match.authorPhoto}
                                alt={match.authorName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              match.authorName.charAt(0).toUpperCase() || '?'
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-medium text-slate-800 truncate">
                                {match.authorName}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                  match.post.type === 'need'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {match.post.type === 'need' ? 'Buying' : 'Selling'}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                score {match.score.toFixed(1)}
                              </span>
                            </div>
                            <p className="font-semibold text-sm text-slate-900 mt-1 truncate">
                              {match.post.title}
                            </p>
                            {match.post.description && (
                              <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                                {match.post.description}
                              </p>
                            )}
                            {(match.post.location || match.post.price != null) && (
                              <p className="text-[11px] text-slate-400 mt-1">
                                {[match.post.location, match.post.price != null ? `${match.post.price} Birr` : null]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                            {match.reasons.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 mt-2">
                                {match.reasons.map((reason, index) => (
                                  <span
                                    key={`${reason}-${index}`}
                                    className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-medium"
                                  >
                                    {reason}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          <button
                            onClick={() => startMatchConversation(match)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 flex-shrink-0"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            {hasConversation ? 'Open chat' : 'Message'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {notice && (
        <div
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-white shadow-lg ${
            notice.type === 'success' ? 'bg-green-600' : 'bg-red-600'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle className="w-5 h-5" />
          ) : (
            <XCircle className="w-5 h-5" />
          )}
          {notice.message}
        </div>
      )}

      {/* Create Post Modal */}
      {showCreatePost && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 p-6 border-b">
              <div>
                <h3 className="text-xl font-bold text-slate-900">Create Post</h3>
                <p className="text-sm text-slate-500 mt-1">
                  Posting as {user?.display_name || 'this user'}
                </p>
              </div>
              <button
                onClick={closeCreatePost}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close create post"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Intent first, like the app */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Type</label>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                  {(['need', 'offer'] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setNewPost((prev) => ({
                        ...prev,
                        type,
                        title: prev.title || generatedTitle({
                          category: prev.category,
                          model: prev.model,
                          isNeed: type === 'need',
                        }),
                      }))}
                      className={`rounded-lg py-2 text-sm font-medium transition ${
                        newPost.type === type
                          ? 'bg-white text-blue-600 shadow-sm'
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {type === 'need' ? 'Buying (Need)' : 'Selling (Offer)'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Brand & model first, then the title — matches the app's Basics step */}
              <div className="rounded-xl border border-slate-200 p-4">
                <h4 className="text-sm font-semibold text-slate-800">Brand &amp; model</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dealora is phone-only: Samsung or iPhone
                </p>
                <div className="grid sm:grid-cols-2 gap-4 mt-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Category <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={newPost.category}
                      onChange={(e) => {
                        const category = e.target.value;
                        setNewPost((prev) => ({
                          ...prev,
                          category,
                          model: '',
                          title: prev.title || generatedTitle({
                            category,
                            model: '',
                            isNeed: prev.type === 'need',
                          }),
                        }));
                      }}
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="">Select a brand</option>
                      {PHONE_CATEGORY_LABELS.map((category) => (
                        <option key={category} value={category}>{category}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Model</label>
                    <select
                      value={newPost.model}
                      onChange={(e) => setNewPost((prev) => ({ ...prev, model: e.target.value }))}
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="">Select a model (optional)</option>
                      {phoneModels
                        .filter((m) => m.enabled && m.brand === newPost.category)
                        .map((m) => (
                          <option key={m.id} value={m.name}>{m.name}</option>
                        ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Photos come before the title, like the app */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Photos {newPost.type === 'offer' && <span className="text-red-500">*</span>}
                </label>
                <label className="flex items-center justify-center gap-2 border border-dashed border-slate-300 rounded-xl px-4 py-4 text-sm text-slate-500 cursor-pointer hover:bg-slate-50">
                  <ImagePlus className="w-5 h-5" />
                  Add photos
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) =>
                      setNewPostFiles(Array.from(e.target.files || []).slice(0, 5))
                    }
                  />
                </label>
                {postPhotoPreviews.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    {postPhotoPreviews.map((preview) => (
                      <div key={preview.url} className="relative">
                        <img
                          src={preview.url}
                          alt={preview.file.name}
                          className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setNewPostFiles((prev) =>
                              prev.filter((file) => file !== preview.file)
                            )
                          }
                          className="absolute -top-1.5 -right-1.5 bg-white rounded-full border border-slate-200 p-0.5 text-slate-500 hover:text-red-600"
                          aria-label="Remove photo"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={newPost.title}
                  onChange={(e) => setNewPost((prev) => ({ ...prev, title: e.target.value }))}
                  className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  placeholder="e.g. iPhone 13 Pro - like new"
                />
                <p className="text-xs text-slate-500 mt-1">
                  Must include Samsung or iPhone and match the selected brand.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Description</label>
                <textarea
                  value={newPost.description}
                  onChange={(e) => setNewPost((prev) => ({ ...prev, description: e.target.value }))}
                  rows={3}
                  className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  placeholder="Describe the phone or what you are looking for"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Location</label>
                  <input
                    type="text"
                    value={newPost.location}
                    onChange={(e) => setNewPost((prev) => ({ ...prev, location: e.target.value }))}
                    className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="e.g. Bole, Addis Ababa"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    {newPost.type === 'need' ? 'Max Budget' : 'Price'} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={newPost.price}
                    onChange={(e) => setNewPost((prev) => ({ ...prev, price: e.target.value }))}
                    className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Birr"
                  />
                </div>
              </div>

              {/* Phone specs — sellers describe the phone, buyers describe their need */}
              <div className="rounded-xl border border-slate-200 p-4">
                <h4 className="text-sm font-semibold text-slate-800">
                  {newPost.type === 'offer' ? 'Phone specs' : 'What you are looking for'}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {newPost.type === 'offer'
                    ? 'Describe the phone you are selling'
                    : 'No IMEI or repair history for buyer posts'}
                </p>
                <div className="grid sm:grid-cols-2 gap-4 mt-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Storage</label>
                    <select
                      value={newPost.type === 'offer' ? newPost.storage_gb : newPost.want_storage_gb}
                      onChange={(e) => setNewPost((prev) => ({
                        ...prev,
                        ...(prev.type === 'offer'
                          ? { storage_gb: e.target.value }
                          : { want_storage_gb: e.target.value }),
                      }))}
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="">Select storage</option>
                      {STORAGE_OPTIONS.map((size) => (
                        <option key={size} value={size}>{size} GB</option>
                      ))}
                    </select>
                  </div>

                  {showsBatteryHealth(newPost.category) && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">
                        {newPost.type === 'offer' ? 'Battery health' : 'Minimum battery health'}
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={newPost.type === 'offer' ? newPost.battery_health_pct : newPost.want_battery_min_pct}
                        onChange={(e) => setNewPost((prev) => ({
                          ...prev,
                          ...(prev.type === 'offer'
                            ? { battery_health_pct: e.target.value }
                            : { want_battery_min_pct: e.target.value }),
                        }))}
                        className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        placeholder="e.g. 85"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      {newPost.type === 'offer'
                        ? (lockKindFor(newPost.category) === 'icloud' ? 'iCloud lock' : 'FRP lock')
                        : 'Lock status'}
                    </label>
                    <select
                      value={newPost.type === 'offer' ? newPost.lock_status : newPost.want_lock_status}
                      onChange={(e) => setNewPost((prev) => ({
                        ...prev,
                        ...(prev.type === 'offer'
                          ? { lock_status: e.target.value }
                          : { want_lock_status: e.target.value }),
                      }))}
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      {newPost.type !== 'offer' && <option value="any">Any lock status</option>}
                      {LOCK_STATES
                        .filter((s) =>
                          showsBatteryHealth(newPost.category)
                            ? s.value !== 'frp'
                            : s.value !== 'icloud'
                        )
                        .map((s) => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Condition</label>
                    <select
                      value={newPost.type === 'offer' ? newPost.condition : newPost.want_condition}
                      onChange={(e) => setNewPost((prev) => ({
                        ...prev,
                        ...(prev.type === 'offer'
                          ? { condition: e.target.value }
                          : { want_condition: e.target.value }),
                      }))}
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="">Select condition</option>
                      {(newPost.type === 'offer' ? CONDITIONS : ['Any', ...CONDITIONS]).map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  {newPost.type === 'offer' && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">IMEI (last 4 digits)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={newPost.imei_last4}
                        onChange={(e) => setNewPost((prev) => ({
                          ...prev,
                          imei_last4: e.target.value.replace(/\D/g, '').slice(0, 4),
                        }))}
                        className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        placeholder="e.g. 4821"
                      />
                    </div>
                  )}

                  {newPost.type === 'offer' && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">Repair history</label>
                      <input
                        type="text"
                        value={newPost.repair_history}
                        onChange={(e) => setNewPost((prev) => ({ ...prev, repair_history: e.target.value }))}
                        className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        placeholder="e.g. Screen replaced, no other repairs"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Accessories</label>
                    <input
                      type="text"
                      value={newPost.type === 'offer' ? newPost.accessories : newPost.want_accessories}
                      onChange={(e) => setNewPost((prev) => ({
                        ...prev,
                        ...(prev.type === 'offer'
                          ? { accessories: e.target.value }
                          : { want_accessories: e.target.value }),
                      }))}
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      placeholder="e.g. Charger, earbuds, case"
                    />
                  </div>

                  <label className="flex items-center gap-2 self-end pb-3 cursor-pointer">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                      checked={newPost.type === 'offer' ? newPost.box_included : newPost.want_box_included}
                      onChange={(e) => setNewPost((prev) => ({
                        ...prev,
                        ...(prev.type === 'offer'
                          ? { box_included: e.target.checked }
                          : { want_box_included: e.target.checked }),
                      }))}
                    />
                    <span className="text-sm text-slate-700">Original box included</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Status</label>
                <select
                  value={newPost.status}
                  onChange={(e) =>
                    setNewPost((prev) => ({
                      ...prev,
                      status: e.target.value as 'active' | 'completed' | 'closed',
                    }))
                  }
                  className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
            </div>

            <div className="flex gap-3 p-6 border-t">
              <button
                onClick={closeCreatePost}
                className="flex-1 px-4 py-2.5 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                onClick={handleCreatePost}
                disabled={creatingPost}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-60"
              >
                {creatingPost ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Creating...
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    Create Post
                  </>
                )}
              </button>
            </div>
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
              <h3 className="text-xl font-bold text-slate-900 mb-2">Delete User?</h3>
              <p className="text-slate-600 mb-6">
                This will permanently delete {user.display_name}'s account and all associated data. This action cannot be undone.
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
                  {saving ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
