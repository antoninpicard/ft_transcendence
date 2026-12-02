<script setup>
defineProps({
  query: { type: String, default: "" },
  users: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  hasMore: { type: Boolean, default: false },
  busyUserId: { type: String, default: "" }
});

defineEmits(["update:query", "send-request", "load-more"]);
</script>

<template>
  <section class="social-card">
    <h3>Ajouter un ami</h3>
    <label class="visually-hidden" for="member-search">Rechercher un membre par pseudo</label>
    <input
      id="member-search"
      :value="query"
      type="search"
      maxlength="20"
      placeholder="Rechercher un pseudo…"
      @input="$emit('update:query', $event.target.value)"
    >
    <ul v-if="query.trim()" class="member-results">
      <li v-for="user in users" :key="user.id">
        <span>{{ user.username }}</span>
        <button type="button" :disabled="busyUserId === user.id" @click="$emit('send-request', user)">Ajouter</button>
      </li>
      <li v-if="users.length === 0 && !loading" class="empty-result">Aucun membre trouvé.</li>
    </ul>
    <p v-else class="social-muted">Saisis un pseudo pour trouver un membre du club.</p>
    <button v-if="hasMore && query.trim()" type="button" class="load-more" :disabled="loading" @click="$emit('load-more')">
      {{ loading ? "Chargement…" : "Charger plus de membres" }}
    </button>
    <p v-if="loading" class="social-muted" role="status">Recherche des membres…</p>
  </section>
</template>

<style scoped>
.social-card { min-width: 0; padding: 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface-solid); }
.social-card h3 { margin: 0 0 10px; color: var(--text); font-size: 1rem; }
.social-card input { min-height: 40px; font-size: .9rem; }
.member-results { display: grid; gap: 7px; max-height: 190px; overflow-y: auto; margin: 10px 0 0; padding: 0; list-style: none; }
.member-results li { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.member-results li span { overflow-wrap: anywhere; font-size: .87rem; }
.member-results button { min-height: 30px; margin: 0; padding: 4px 9px; font-size: .75rem; }
.empty-result, .social-muted { color: var(--text-soft); font-size: .85rem; }
.social-muted { margin: 9px 0 0; }
.load-more { width: 100%; min-height: 34px; margin-top: 8px; padding: 5px; font-size: .78rem; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
</style>