export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      achats_utilisateurs: {
        Row: {
          cree_le: string
          demo: boolean
          email: string | null
          fonction: string
          id: string
          nom: string
          ordre: number
          roles: string[]
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          demo?: boolean
          email?: string | null
          fonction?: string
          id: string
          nom: string
          ordre?: number
          roles?: string[]
          user_id?: string | null
        }
        Update: {
          cree_le?: string
          demo?: boolean
          email?: string | null
          fonction?: string
          id?: string
          nom?: string
          ordre?: number
          roles?: string[]
          user_id?: string | null
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          created_at: string
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      requests: {
        Row: {
          business_unit_id: string
          created_at: string
          data: NonNullable<Json>
          deleted_at: string | null
          deleted_by: string | null
          id: string
          owner_id: string | null
          reference: string
          requester_id: string | null
          requester_name: string
          revision: number
          status: string
          updated_at: string
          validated_at: string | null
          validated_by: string | null
          validation_administrative: string
        }
        ComputedFields: never
        Insert: {
          business_unit_id: string
          created_at?: string
          data?: NonNullable<Json>
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          owner_id?: string | null
          reference: string
          requester_id?: string | null
          requester_name: string
          revision?: number
          status?: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
          validation_administrative?: string
        }
        Update: {
          business_unit_id?: string
          created_at?: string
          data?: NonNullable<Json>
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          owner_id?: string | null
          reference?: string
          requester_id?: string | null
          requester_name?: string
          revision?: number
          status?: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
          validation_administrative?: string
        }
        Relationships: []
      }
      suivi_activites: {
        Row: {
          description: string
          id: string
          nom: string
          ordre: number
        }
        ComputedFields: never
        Insert: {
          description?: string
          id: string
          nom: string
          ordre?: number
        }
        Update: {
          description?: string
          id?: string
          nom?: string
          ordre?: number
        }
        Relationships: []
      }
      suivi_affectations: {
        Row: {
          site_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          site_id: string
          user_id: string
        }
        Update: {
          site_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_affectations_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "suivi_sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_affectations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_aliments: {
        Row: {
          actif: boolean
          id: string
          nom: string
          ordre: number
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          id: string
          nom: string
          ordre?: number
        }
        Update: {
          actif?: boolean
          id?: string
          nom?: string
          ordre?: number
        }
        Relationships: []
      }
      suivi_blocages: {
        Row: {
          cause: string
          chantier_id: string
          critique: boolean
          decide_le: string | null
          decide_par: string | null
          decision: string | null
          decision_attendue: string
          echeance_decision: string
          id: string
          leve_commentaire: string | null
          leve_le: string | null
          leve_par: string | null
          signale_le: string
          signale_par: string
          statut: Database["public"]["Enums"]["suivi_blocage_statut"]
          tache_id: string | null
        }
        ComputedFields: never
        Insert: {
          cause: string
          chantier_id: string
          critique?: boolean
          decide_le?: string | null
          decide_par?: string | null
          decision?: string | null
          decision_attendue: string
          echeance_decision: string
          id?: string
          leve_commentaire?: string | null
          leve_le?: string | null
          leve_par?: string | null
          signale_le?: string
          signale_par: string
          statut?: Database["public"]["Enums"]["suivi_blocage_statut"]
          tache_id?: string | null
        }
        Update: {
          cause?: string
          chantier_id?: string
          critique?: boolean
          decide_le?: string | null
          decide_par?: string | null
          decision?: string | null
          decision_attendue?: string
          echeance_decision?: string
          id?: string
          leve_commentaire?: string | null
          leve_le?: string | null
          leve_par?: string | null
          signale_le?: string
          signale_par?: string
          statut?: Database["public"]["Enums"]["suivi_blocage_statut"]
          tache_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "suivi_blocages_chantier_id_fkey"
            columns: ["chantier_id"]
            isOneToOne: false
            referencedRelation: "suivi_chantiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_blocages_decide_par_fkey"
            columns: ["decide_par"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_blocages_leve_par_fkey"
            columns: ["leve_par"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_blocages_signale_par_fkey"
            columns: ["signale_par"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_blocages_tache_id_fkey"
            columns: ["tache_id"]
            isOneToOne: false
            referencedRelation: "suivi_taches"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_bovins: {
        Row: {
          boucle: string
          categorie: string
          cree_le: string
          date_entree: string | null
          date_naissance: string | null
          date_sortie: string | null
          id: string
          lot_id: string | null
          nom: string
          note: string
          poids_entree_kg: number | null
          race: string
          sexe: string
          site_id: string
          statut: string
        }
        ComputedFields: never
        Insert: {
          boucle: string
          categorie?: string
          cree_le?: string
          date_entree?: string | null
          date_naissance?: string | null
          date_sortie?: string | null
          id?: string
          lot_id?: string | null
          nom?: string
          note?: string
          poids_entree_kg?: number | null
          race?: string
          sexe?: string
          site_id: string
          statut?: string
        }
        Update: {
          boucle?: string
          categorie?: string
          cree_le?: string
          date_entree?: string | null
          date_naissance?: string | null
          date_sortie?: string | null
          id?: string
          lot_id?: string | null
          nom?: string
          note?: string
          poids_entree_kg?: number | null
          race?: string
          sexe?: string
          site_id?: string
          statut?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_bovins_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "suivi_lots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_bovins_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "suivi_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_chantier_sites: {
        Row: {
          chantier_id: string
          site_id: string
        }
        ComputedFields: never
        Insert: {
          chantier_id: string
          site_id: string
        }
        Update: {
          chantier_id?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_chantier_sites_chantier_id_fkey"
            columns: ["chantier_id"]
            isOneToOne: false
            referencedRelation: "suivi_chantiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_chantier_sites_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "suivi_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_chantiers: {
        Row: {
          activite: string | null
          created_at: string
          cree_par: string | null
          date_fin: string | null
          directeur_id: string | null
          id: string
          livrables: string
          nom: string
          objectif: string
        }
        ComputedFields: never
        Insert: {
          activite?: string | null
          created_at?: string
          cree_par?: string | null
          date_fin?: string | null
          directeur_id?: string | null
          id?: string
          livrables?: string
          nom: string
          objectif?: string
        }
        Update: {
          activite?: string | null
          created_at?: string
          cree_par?: string | null
          date_fin?: string | null
          directeur_id?: string | null
          id?: string
          livrables?: string
          nom?: string
          objectif?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_chantiers_activite_fkey"
            columns: ["activite"]
            isOneToOne: false
            referencedRelation: "suivi_activites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_chantiers_cree_par_fkey"
            columns: ["cree_par"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_chantiers_directeur_id_fkey"
            columns: ["directeur_id"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_charge_categories: {
        Row: {
          description: string
          id: string
          libelle: string
          nature: string
          ordre: number
        }
        ComputedFields: never
        Insert: {
          description?: string
          id: string
          libelle: string
          nature: string
          ordre?: number
        }
        Update: {
          description?: string
          id?: string
          libelle?: string
          nature?: string
          ordre?: number
        }
        Relationships: []
      }
      suivi_charge_comptes: {
        Row: {
          classe: string
          libelle: string
          numero: string
        }
        ComputedFields: never
        Insert: {
          classe?: string
          libelle?: string
          numero: string
        }
        Update: {
          classe?: string
          libelle?: string
          numero?: string
        }
        Relationships: []
      }
      suivi_charges: {
        Row: {
          analytique: string | null
          annee: number
          categorie_id: string
          commentaire: string | null
          compte_numero: string | null
          compte_origine: string | null
          created_at: string
          date_charge: string | null
          id: string
          journal: string | null
          libelle: string
          ligne: number
          montant: number
          partenaire: string | null
          piece: string | null
          remarque: string | null
          site: string | null
          source: string
          statut: string
          traitement: string | null
        }
        ComputedFields: never
        Insert: {
          analytique?: string | null
          annee: number
          categorie_id: string
          commentaire?: string | null
          compte_numero?: string | null
          compte_origine?: string | null
          created_at?: string
          date_charge?: string | null
          id?: string
          journal?: string | null
          libelle?: string
          ligne: number
          montant: number
          partenaire?: string | null
          piece?: string | null
          remarque?: string | null
          site?: string | null
          source?: string
          statut?: string
          traitement?: string | null
        }
        Update: {
          analytique?: string | null
          annee?: number
          categorie_id?: string
          commentaire?: string | null
          compte_numero?: string | null
          compte_origine?: string | null
          created_at?: string
          date_charge?: string | null
          id?: string
          journal?: string | null
          libelle?: string
          ligne?: number
          montant?: number
          partenaire?: string | null
          piece?: string | null
          remarque?: string | null
          site?: string | null
          source?: string
          statut?: string
          traitement?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "suivi_charges_categorie_id_fkey"
            columns: ["categorie_id"]
            isOneToOne: false
            referencedRelation: "suivi_charge_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_charges_controle: {
        Row: {
          nb_lignes: number | null
          total_odoo: number
          trimestre: string
        }
        ComputedFields: never
        Insert: {
          nb_lignes?: number | null
          total_odoo: number
          trimestre: string
        }
        Update: {
          nb_lignes?: number | null
          total_odoo?: number
          trimestre?: string
        }
        Relationships: []
      }
      suivi_charges_import_controle: {
        Row: {
          import_id: string
          nb_lignes: number | null
          total_odoo: number
          trimestre: string
        }
        ComputedFields: never
        Insert: {
          import_id: string
          nb_lignes?: number | null
          total_odoo: number
          trimestre: string
        }
        Update: {
          import_id?: string
          nb_lignes?: number | null
          total_odoo?: number
          trimestre?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_charges_import_controle_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "suivi_charges_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_charges_import_lignes: {
        Row: {
          analytique: string | null
          avoir: boolean
          categorie: string
          classe: string | null
          compte: string | null
          compte_libelle: string | null
          date_charge: string
          doublon: string | null
          import_id: string
          journal: string | null
          libelle: string | null
          ligne: number
          montant: number
          nature: string
          partenaire: string | null
          piece: string | null
          raison: string | null
        }
        ComputedFields: never
        Insert: {
          analytique?: string | null
          avoir?: boolean
          categorie: string
          classe?: string | null
          compte?: string | null
          compte_libelle?: string | null
          date_charge: string
          doublon?: string | null
          import_id: string
          journal?: string | null
          libelle?: string | null
          ligne: number
          montant: number
          nature: string
          partenaire?: string | null
          piece?: string | null
          raison?: string | null
        }
        Update: {
          analytique?: string | null
          avoir?: boolean
          categorie?: string
          classe?: string | null
          compte?: string | null
          compte_libelle?: string | null
          date_charge?: string
          doublon?: string | null
          import_id?: string
          journal?: string | null
          libelle?: string | null
          ligne?: number
          montant?: number
          nature?: string
          partenaire?: string | null
          piece?: string | null
          raison?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "suivi_charges_import_lignes_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "suivi_charges_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_charges_imports: {
        Row: {
          created_at: string
          fichier: string
          id: string
          par: string
          resume: Json | null
          statut: string
          valide_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fichier: string
          id?: string
          par?: string
          resume?: Json | null
          statut?: string
          valide_at?: string | null
        }
        Update: {
          created_at?: string
          fichier?: string
          id?: string
          par?: string
          resume?: Json | null
          statut?: string
          valide_at?: string | null
        }
        Relationships: []
      }
      suivi_invitations: {
        Row: {
          active_le: string | null
          activites: string[]
          email: string | null
          fonction: string
          id: string
          nom: string
          roles: string[]
          sites: string[]
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          active_le?: string | null
          activites?: string[]
          email?: string | null
          fonction?: string
          id: string
          nom: string
          roles?: string[]
          sites?: string[]
          user_id?: string | null
        }
        Update: {
          active_le?: string | null
          activites?: string[]
          email?: string | null
          fonction?: string
          id?: string
          nom?: string
          roles?: string[]
          sites?: string[]
          user_id?: string | null
        }
        Relationships: []
      }
      suivi_journal: {
        Row: {
          at: string
          auteur_id: string | null
          chantier_id: string
          id: number
          texte: string
          type: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          auteur_id?: string | null
          chantier_id: string
          id?: never
          texte: string
          type: string
        }
        Update: {
          at?: string
          auteur_id?: string | null
          chantier_id?: string
          id?: never
          texte?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_journal_auteur_id_fkey"
            columns: ["auteur_id"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_journal_chantier_id_fkey"
            columns: ["chantier_id"]
            isOneToOne: false
            referencedRelation: "suivi_chantiers"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_lots: {
        Row: {
          chantier_id: string | null
          code: string
          etable: string
          id: string
          libelle: string
          site_id: string
        }
        ComputedFields: never
        Insert: {
          chantier_id?: string | null
          code: string
          etable?: string
          id?: string
          libelle: string
          site_id: string
        }
        Update: {
          chantier_id?: string | null
          code?: string
          etable?: string
          id?: string
          libelle?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_lots_chantier_id_fkey"
            columns: ["chantier_id"]
            isOneToOne: false
            referencedRelation: "suivi_chantiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_lots_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "suivi_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_objectifs: {
        Row: {
          annee: number
          id: string
          maj_le: string
          maj_par: string | null
          mois: number | null
          note: string
          produit_id: string
          quantite: number
          site_id: string | null
          trimestre: number | null
        }
        ComputedFields: never
        Insert: {
          annee: number
          id?: string
          maj_le?: string
          maj_par?: string | null
          mois?: number | null
          note?: string
          produit_id: string
          quantite: number
          site_id?: string | null
          trimestre?: number | null
        }
        Update: {
          annee?: number
          id?: string
          maj_le?: string
          maj_par?: string | null
          mois?: number | null
          note?: string
          produit_id?: string
          quantite?: number
          site_id?: string | null
          trimestre?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "suivi_objectifs_maj_par_fkey"
            columns: ["maj_par"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_objectifs_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "suivi_produits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_objectifs_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "suivi_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_ouvriers: {
        Row: {
          actif: boolean
          id: string
          nom: string
          site_id: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          id?: string
          nom: string
          site_id: string
        }
        Update: {
          actif?: boolean
          id?: string
          nom?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_ouvriers_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "suivi_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_pesees: {
        Row: {
          auteur_id: string
          bovin_id: string
          date_pesee: string
          id: string
          modifiee_le: string | null
          poids_kg: number
          poids_saisi_kg: number | null
          recue_le: string
          saisie_le: string
          site_id: string
        }
        ComputedFields: never
        Insert: {
          auteur_id: string
          bovin_id: string
          date_pesee: string
          id: string
          modifiee_le?: string | null
          poids_kg: number
          poids_saisi_kg?: number | null
          recue_le?: string
          saisie_le?: string
          site_id: string
        }
        Update: {
          auteur_id?: string
          bovin_id?: string
          date_pesee?: string
          id?: string
          modifiee_le?: string | null
          poids_kg?: number
          poids_saisi_kg?: number | null
          recue_le?: string
          saisie_le?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_pesees_auteur_id_fkey"
            columns: ["auteur_id"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_pesees_bovin_id_fkey"
            columns: ["bovin_id"]
            isOneToOne: false
            referencedRelation: "suivi_bovins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_pesees_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "suivi_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_points: {
        Row: {
          auteur_id: string
          avance: string
          bloque: string
          chantier_id: string
          cree_le: string
          date_point: string
          id: string
          tache_id: string | null
          tenable: Database["public"]["Enums"]["suivi_tenable"]
        }
        ComputedFields: never
        Insert: {
          auteur_id: string
          avance?: string
          bloque?: string
          chantier_id: string
          cree_le?: string
          date_point?: string
          id?: string
          tache_id?: string | null
          tenable: Database["public"]["Enums"]["suivi_tenable"]
        }
        Update: {
          auteur_id?: string
          avance?: string
          bloque?: string
          chantier_id?: string
          cree_le?: string
          date_point?: string
          id?: string
          tache_id?: string | null
          tenable?: Database["public"]["Enums"]["suivi_tenable"]
        }
        Relationships: [
          {
            foreignKeyName: "suivi_points_auteur_id_fkey"
            columns: ["auteur_id"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_points_chantier_id_fkey"
            columns: ["chantier_id"]
            isOneToOne: false
            referencedRelation: "suivi_chantiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_points_tache_id_fkey"
            columns: ["tache_id"]
            isOneToOne: false
            referencedRelation: "suivi_taches"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_production: {
        Row: {
          annulee_le: string | null
          annulee_par: string | null
          auteur_id: string
          date_prod: string
          id: string
          note: string
          produit_id: string
          quantite: number
          saisie_le: string
          site_id: string
        }
        ComputedFields: never
        Insert: {
          annulee_le?: string | null
          annulee_par?: string | null
          auteur_id: string
          date_prod: string
          id: string
          note?: string
          produit_id: string
          quantite: number
          saisie_le?: string
          site_id: string
        }
        Update: {
          annulee_le?: string | null
          annulee_par?: string | null
          auteur_id?: string
          date_prod?: string
          id?: string
          note?: string
          produit_id?: string
          quantite?: number
          saisie_le?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_production_annulee_par_fkey"
            columns: ["annulee_par"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_production_auteur_id_fkey"
            columns: ["auteur_id"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_production_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "suivi_produits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_production_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "suivi_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_produits: {
        Row: {
          actif: boolean
          id: string
          nom: string
          ordre: number
          source: string
          unite: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          id: string
          nom: string
          ordre?: number
          source?: string
          unite: string
        }
        Update: {
          actif?: boolean
          id?: string
          nom?: string
          ordre?: number
          source?: string
          unite?: string
        }
        Relationships: []
      }
      suivi_profils: {
        Row: {
          activites: string[]
          created_at: string
          fonction: string
          id: string
          nom: string
        }
        ComputedFields: never
        Insert: {
          activites?: string[]
          created_at?: string
          fonction?: string
          id: string
          nom: string
        }
        Update: {
          activites?: string[]
          created_at?: string
          fonction?: string
          id?: string
          nom?: string
        }
        Relationships: []
      }
      suivi_rations: {
        Row: {
          aliment_id: string
          annulee_le: string | null
          annulee_par: string | null
          auteur_id: string
          bovin_id: string | null
          date_ration: string
          donne_par: string
          id: string
          lot_id: string | null
          moment: string
          quantite_kg: number
          recue_le: string
          repartie_sur: string[]
          saisie_le: string
          site_id: string
        }
        ComputedFields: never
        Insert: {
          aliment_id: string
          annulee_le?: string | null
          annulee_par?: string | null
          auteur_id: string
          bovin_id?: string | null
          date_ration: string
          donne_par?: string
          id: string
          lot_id?: string | null
          moment?: string
          quantite_kg: number
          recue_le?: string
          repartie_sur: string[]
          saisie_le?: string
          site_id: string
        }
        Update: {
          aliment_id?: string
          annulee_le?: string | null
          annulee_par?: string | null
          auteur_id?: string
          bovin_id?: string | null
          date_ration?: string
          donne_par?: string
          id?: string
          lot_id?: string | null
          moment?: string
          quantite_kg?: number
          recue_le?: string
          repartie_sur?: string[]
          saisie_le?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_rations_aliment_id_fkey"
            columns: ["aliment_id"]
            isOneToOne: false
            referencedRelation: "suivi_aliments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_rations_annulee_par_fkey"
            columns: ["annulee_par"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_rations_auteur_id_fkey"
            columns: ["auteur_id"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_rations_bovin_id_fkey"
            columns: ["bovin_id"]
            isOneToOne: false
            referencedRelation: "suivi_bovins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_rations_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "suivi_lots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_rations_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "suivi_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_resultats_mensuels: {
        Row: {
          abattus: number | null
          achats_bovins: number | null
          activite: string
          charges_boeufs: number | null
          chiffre_affaires: number | null
          couts_directs: number | null
          marge_brute: number | null
          mois: string
          note: string
          stock_valorise: number | null
          ventes_abats: number | null
          ventes_viande: number | null
        }
        ComputedFields: never
        Insert: {
          abattus?: number | null
          achats_bovins?: number | null
          activite: string
          charges_boeufs?: number | null
          chiffre_affaires?: number | null
          couts_directs?: number | null
          marge_brute?: number | null
          mois: string
          note?: string
          stock_valorise?: number | null
          ventes_abats?: number | null
          ventes_viande?: number | null
        }
        Update: {
          abattus?: number | null
          achats_bovins?: number | null
          activite?: string
          charges_boeufs?: number | null
          chiffre_affaires?: number | null
          couts_directs?: number | null
          marge_brute?: number | null
          mois?: string
          note?: string
          stock_valorise?: number | null
          ventes_abats?: number | null
          ventes_viande?: number | null
        }
        Relationships: []
      }
      suivi_roles: {
        Row: {
          role: Database["public"]["Enums"]["suivi_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          role: Database["public"]["Enums"]["suivi_role"]
          user_id: string
        }
        Update: {
          role?: Database["public"]["Enums"]["suivi_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_site_cultures: {
        Row: {
          a_confirmer: boolean
          id: string
          libelle: string
          note: string
          ordre: number
          produit_id: string | null
          site_id: string
          superficie_ha: number | null
        }
        ComputedFields: never
        Insert: {
          a_confirmer?: boolean
          id?: string
          libelle: string
          note?: string
          ordre?: number
          produit_id?: string | null
          site_id: string
          superficie_ha?: number | null
        }
        Update: {
          a_confirmer?: boolean
          id?: string
          libelle?: string
          note?: string
          ordre?: number
          produit_id?: string | null
          site_id?: string
          superficie_ha?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "suivi_site_cultures_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "suivi_produits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_site_cultures_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "suivi_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_sites: {
        Row: {
          activite: string
          code: string
          foncier: string
          id: string
          nom: string
          note_site: string
          ordre: number
          superficie_a_confirmer: boolean
          superficie_disponible_ha: number | null
          superficie_exploitee_ha: number | null
          superficie_ha: number | null
        }
        ComputedFields: never
        Insert: {
          activite?: string
          code: string
          foncier?: string
          id?: string
          nom: string
          note_site?: string
          ordre?: number
          superficie_a_confirmer?: boolean
          superficie_disponible_ha?: number | null
          superficie_exploitee_ha?: number | null
          superficie_ha?: number | null
        }
        Update: {
          activite?: string
          code?: string
          foncier?: string
          id?: string
          nom?: string
          note_site?: string
          ordre?: number
          superficie_a_confirmer?: boolean
          superficie_disponible_ha?: number | null
          superficie_exploitee_ha?: number | null
          superficie_ha?: number | null
        }
        Relationships: []
      }
      suivi_stock_aliment_mvts: {
        Row: {
          aliment_id: string
          annule_le: string | null
          annule_par: string | null
          auteur_id: string
          date_mvt: string
          fournisseur: string
          id: string
          note: string
          operation_id: string
          prix_kg: number | null
          quantite_kg: number
          recue_le: string
          saisie_le: string
          site_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          aliment_id: string
          annule_le?: string | null
          annule_par?: string | null
          auteur_id: string
          date_mvt: string
          fournisseur?: string
          id?: string
          note?: string
          operation_id: string
          prix_kg?: number | null
          quantite_kg: number
          recue_le?: string
          saisie_le?: string
          site_id: string
          type: string
        }
        Update: {
          aliment_id?: string
          annule_le?: string | null
          annule_par?: string | null
          auteur_id?: string
          date_mvt?: string
          fournisseur?: string
          id?: string
          note?: string
          operation_id?: string
          prix_kg?: number | null
          quantite_kg?: number
          recue_le?: string
          saisie_le?: string
          site_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_stock_aliment_mvts_aliment_id_fkey"
            columns: ["aliment_id"]
            isOneToOne: false
            referencedRelation: "suivi_aliments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_stock_aliment_mvts_annule_par_fkey"
            columns: ["annule_par"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_stock_aliment_mvts_auteur_id_fkey"
            columns: ["auteur_id"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_stock_aliment_mvts_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "suivi_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_taches: {
        Row: {
          avancement: number
          chantier_id: string
          critique: boolean
          echeance: string
          id: string
          livrable: string
          maj_le: string | null
          maj_par: string | null
          nom: string
          ordre: number
          responsable: string
          responsable_id: string | null
          validee: boolean
        }
        ComputedFields: never
        Insert: {
          avancement?: number
          chantier_id: string
          critique?: boolean
          echeance: string
          id?: string
          livrable?: string
          maj_le?: string | null
          maj_par?: string | null
          nom: string
          ordre?: number
          responsable?: string
          responsable_id?: string | null
          validee?: boolean
        }
        Update: {
          avancement?: number
          chantier_id?: string
          critique?: boolean
          echeance?: string
          id?: string
          livrable?: string
          maj_le?: string | null
          maj_par?: string | null
          nom?: string
          ordre?: number
          responsable?: string
          responsable_id?: string | null
          validee?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "suivi_taches_chantier_id_fkey"
            columns: ["chantier_id"]
            isOneToOne: false
            referencedRelation: "suivi_chantiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_taches_maj_par_fkey"
            columns: ["maj_par"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_taches_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
        ]
      }
      suivi_viande_morceaux: {
        Row: {
          actif: boolean
          categorie: string
          id: string
          nom: string
          ordre: number
          prix_kg: number | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          categorie: string
          id: string
          nom: string
          ordre?: number
          prix_kg?: number | null
        }
        Update: {
          actif?: boolean
          categorie?: string
          id?: string
          nom?: string
          ordre?: number
          prix_kg?: number | null
        }
        Relationships: []
      }
      suivi_viande_mvts: {
        Row: {
          annule_le: string | null
          annule_par: string | null
          auteur_id: string
          bovin_id: string | null
          client: string
          date_mvt: string
          id: string
          morceau_id: string
          motif: string
          note: string
          operation_id: string
          prix_kg: number | null
          quantite_kg: number
          recue_le: string
          saisie_le: string
          type: string
        }
        ComputedFields: never
        Insert: {
          annule_le?: string | null
          annule_par?: string | null
          auteur_id: string
          bovin_id?: string | null
          client?: string
          date_mvt: string
          id?: string
          morceau_id: string
          motif: string
          note?: string
          operation_id: string
          prix_kg?: number | null
          quantite_kg: number
          recue_le?: string
          saisie_le?: string
          type: string
        }
        Update: {
          annule_le?: string | null
          annule_par?: string | null
          auteur_id?: string
          bovin_id?: string | null
          client?: string
          date_mvt?: string
          id?: string
          morceau_id?: string
          motif?: string
          note?: string
          operation_id?: string
          prix_kg?: number | null
          quantite_kg?: number
          recue_le?: string
          saisie_le?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "suivi_viande_mvts_annule_par_fkey"
            columns: ["annule_par"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_viande_mvts_auteur_id_fkey"
            columns: ["auteur_id"]
            isOneToOne: false
            referencedRelation: "suivi_profils"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_viande_mvts_bovin_id_fkey"
            columns: ["bovin_id"]
            isOneToOne: false
            referencedRelation: "suivi_bovins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suivi_viande_mvts_morceau_id_fkey"
            columns: ["morceau_id"]
            isOneToOne: false
            referencedRelation: "suivi_viande_morceaux"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      achats_a_role: { Args: { p_role: string }; Returns: boolean }
      achats_cle_reglages: { Args: Record<PropertyKey, never>; Returns: string }
      achats_est_demo: { Args: { p_id: string }; Returns: boolean }
      achats_moi: { Args: Record<PropertyKey, never>; Returns: Json }
      achats_mon_id: { Args: Record<PropertyKey, never>; Returns: string }
      achats_suis_demo: { Args: Record<PropertyKey, never>; Returns: boolean }
      achats_voit_requete: {
        Args: {
          p_data: Json
          p_deleted: string
          p_owner: string
          p_requester: string
          p_status: string
        }
        Returns: boolean
      }
      suivi_a_role: {
        Args: { p_role: Database["public"]["Enums"]["suivi_role"] }
        Returns: boolean
      }
      suivi_activer_compte: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      suivi_activer_comptes_en_attente: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      suivi_activer_invitation: { Args: { p_uid: string }; Returns: boolean }
      suivi_activites_responsables: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      suivi_ajouter_aliment: { Args: { p_nom: string }; Returns: string }
      suivi_ajouter_site: {
        Args: { p_activite?: string; p_nom: string }
        Returns: Json
      }
      suivi_ajouter_tache: {
        Args: {
          p_chantier: string
          p_critique?: boolean
          p_echeance: string
          p_livrable: string
          p_nom: string
          p_responsable: string
          p_responsable_id?: string
        }
        Returns: string
      }
      suivi_annuler_production: { Args: { p_id: string }; Returns: Json }
      suivi_annuler_ration: { Args: { p_id: string }; Returns: Json }
      suivi_annuler_stock: {
        Args: { p_genre: string; p_operation: string }
        Returns: Json
      }
      suivi_chantiers: { Args: Record<PropertyKey, never>; Returns: Json }
      suivi_charges_import_controle: {
        Args: { p_controle: Json; p_import: string }
        Returns: number
      }
      suivi_charges_import_debut: {
        Args: { p_fichier: string }
        Returns: string
      }
      suivi_charges_import_lot: {
        Args: { p_import: string; p_lignes: Json }
        Returns: number
      }
      suivi_charges_import_valider: {
        Args: { p_attendu: number; p_import: string }
        Returns: Json
      }
      suivi_charges_lignes: {
        Args: { p_annee?: number; p_categorie: string }
        Returns: Json
      }
      suivi_charges_vue: { Args: Record<PropertyKey, never>; Returns: Json }
      suivi_conso_bovin: {
        Args: { p_au: string; p_bovin: string; p_du: string }
        Returns: {
          jours: number
          kg: number
        }[]
      }
      suivi_conso_jours: {
        Args: { p_au: string; p_du: string }
        Returns: {
          aliment_id: string
          bovin_id: string
          jour: string
          kg: number
        }[]
      }
      suivi_corriger_pesee: {
        Args: { p_id: string; p_poids: number }
        Returns: Json
      }
      suivi_creer_chantier: {
        Args: {
          p_activite: string
          p_date_fin: string
          p_directeur: string
          p_livrables?: string
          p_nom: string
          p_objectif: string
          p_sites?: string[]
        }
        Returns: string
      }
      suivi_decider: {
        Args: { p_blocage: string; p_decision: string }
        Returns: Json
      }
      suivi_dirige: { Args: { p_chantier: string }; Returns: boolean }
      suivi_elevage_journal: { Args: { p_jours?: number }; Returns: Json }
      suivi_elevage_saisie: { Args: { p_site?: string }; Returns: Json }
      suivi_elevage_saisies_jour: {
        Args: { p_jour: string; p_site: string }
        Returns: Json
      }
      suivi_elevage_synthese: { Args: { p_jours?: number }; Returns: Json }
      suivi_enregistrer_animal: {
        Args: {
          p_boucle: string
          p_categorie: string
          p_date_entree?: string
          p_date_naissance?: string
          p_date_sortie?: string
          p_id: string
          p_lot: string
          p_nom?: string
          p_note?: string
          p_poids_entree?: number
          p_race?: string
          p_sexe?: string
          p_site: string
          p_statut?: string
        }
        Returns: string
      }
      suivi_enregistrer_culture: {
        Args: {
          p_a_confirmer?: boolean
          p_id: string
          p_libelle: string
          p_note?: string
          p_produit: string
          p_site: string
          p_superficie: number
        }
        Returns: Json
      }
      suivi_enregistrer_enclos: {
        Args: {
          p_code: string
          p_id: string
          p_libelle: string
          p_site: string
        }
        Returns: string
      }
      suivi_enregistrer_ouvrier: {
        Args: { p_actif?: boolean; p_nom: string; p_site: string }
        Returns: Json
      }
      suivi_enregistrer_pesee: {
        Args: {
          p_boucle: string
          p_date: string
          p_id: string
          p_poids: number
          p_saisie_le?: string
          p_site: string
        }
        Returns: Json
      }
      suivi_enregistrer_ration: {
        Args: {
          p_aliment: string
          p_boucle: string
          p_date: string
          p_donne_par?: string
          p_id: string
          p_lot: string
          p_moment?: string
          p_quantite: number
          p_saisie_le?: string
          p_site: string
        }
        Returns: Json
      }
      suivi_enregistrer_stock_aliment: {
        Args: {
          p_date: string
          p_fournisseur?: string
          p_lignes: Json
          p_note?: string
          p_operation: string
          p_saisie_le?: string
          p_site: string
          p_type: string
        }
        Returns: Json
      }
      suivi_enregistrer_stock_viande: {
        Args: {
          p_boucle?: string
          p_client?: string
          p_date: string
          p_lignes: Json
          p_motif: string
          p_note?: string
          p_operation: string
          p_saisie_le?: string
          p_type: string
        }
        Returns: Json
      }
      suivi_equipe: { Args: Record<PropertyKey, never>; Returns: Json }
      suivi_est_chef_de: { Args: { p_site: string }; Returns: boolean }
      suivi_est_ouvrier_de: { Args: { p_site: string }; Returns: boolean }
      suivi_est_president: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      suivi_fiche_animal: {
        Args: { p_bovin: string; p_jours?: number }
        Returns: Json
      }
      suivi_fixe_objectifs: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      suivi_fixer_objectif: {
        Args: {
          p_annee: number
          p_mois: number
          p_note?: string
          p_produit: string
          p_quantite: number
          p_site: string
          p_trimestre: number
        }
        Returns: Json
      }
      suivi_fixer_plan_site: {
        Args: {
          p_annee: number
          p_annuel: number
          p_mois: number[]
          p_note?: string
          p_produit: string
          p_site: string
        }
        Returns: Json
      }
      suivi_fixer_production_mois: {
        Args: {
          p_annee: number
          p_mois: number[]
          p_produit: string
          p_site: string
        }
        Returns: Json
      }
      suivi_gere_elevage: { Args: Record<PropertyKey, never>; Returns: boolean }
      suivi_gere_viande: { Args: Record<PropertyKey, never>; Returns: boolean }
      suivi_importe_charges: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      suivi_indicateurs_bovin: { Args: { p_bovin: string }; Returns: Json }
      suivi_journaliser: {
        Args: { p_chantier: string; p_texte: string; p_type: string }
        Returns: undefined
      }
      suivi_lever_blocage: {
        Args: { p_blocage: string; p_commentaire?: string }
        Returns: Json
      }
      suivi_maj_tache: {
        Args: {
          p_avancement: number
          p_commentaire?: string
          p_tache: string
          p_validee?: boolean
        }
        Returns: Json
      }
      suivi_modifier_chantier: {
        Args: {
          p_activite: string
          p_chantier: string
          p_date_fin: string
          p_directeur: string
          p_livrables?: string
          p_nom: string
          p_objectif: string
          p_sites?: string[]
        }
        Returns: Json
      }
      suivi_modifier_site: {
        Args: {
          p_a_confirmer: boolean
          p_disponible: number
          p_exploitee: number
          p_foncier: string
          p_note?: string
          p_site: string
          p_superficie: number
        }
        Returns: Json
      }
      suivi_modifier_tache: {
        Args: {
          p_critique?: boolean
          p_echeance: string
          p_livrable: string
          p_nom: string
          p_responsable: string
          p_responsable_id?: string
          p_tache: string
        }
        Returns: Json
      }
      suivi_moi: { Args: Record<PropertyKey, never>; Returns: Json }
      suivi_nom_enclos: {
        Args: { p_code: string; p_etable: string; p_libelle: string }
        Returns: string
      }
      suivi_nom_responsable: {
        Args: { p_responsable: string; p_responsable_id: string }
        Returns: string
      }
      suivi_nommer_enclos: {
        Args: { p_etable: string; p_id: string; p_nom: string }
        Returns: Json
      }
      suivi_pesees_lot: {
        Args: { p_au: string; p_du: string; p_lot: string }
        Returns: Json
      }
      suivi_point_chantier: {
        Args: {
          p_avance?: string
          p_avancement: number
          p_cause?: string
          p_chantier: string
          p_decision_attendue?: string
          p_echeance_decision?: string
          p_tache: string
          p_tenable: Database["public"]["Enums"]["suivi_tenable"]
          p_validee: boolean
        }
        Returns: Json
      }
      suivi_points_poids: {
        Args: { p_bovin: string }
        Returns: {
          jour: string
          poids: number
          source: string
        }[]
      }
      suivi_prix_morceau: {
        Args: { p_morceau: string; p_prix: number }
        Returns: Json
      }
      suivi_production_annee: { Args: { p_annee: number }; Returns: Json }
      suivi_production_saisie: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      suivi_referentiel: { Args: Record<PropertyKey, never>; Returns: Json }
      suivi_registre: { Args: { p_site?: string }; Returns: Json }
      suivi_responsable_de: { Args: { p_chantier: string }; Returns: boolean }
      suivi_resultats: { Args: { p_activite: string }; Returns: Json }
      suivi_retirer_culture: { Args: { p_id: string }; Returns: Json }
      suivi_retirer_tache: { Args: { p_tache: string }; Returns: Json }
      suivi_saisies_du_jour: {
        Args: { p_jour: string; p_site: string }
        Returns: Json
      }
      suivi_saisir_production: {
        Args: {
          p_date: string
          p_id: string
          p_note?: string
          p_produit: string
          p_quantite: number
          p_site: string
        }
        Returns: Json
      }
      suivi_saisit_elevage: { Args: { p_site: string }; Returns: boolean }
      suivi_saisit_production: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      suivi_site: { Args: { p_site: string }; Returns: Json }
      suivi_sort_viande: { Args: Record<PropertyKey, never>; Returns: boolean }
      suivi_stock_aliment: { Args: { p_site?: string }; Returns: Json }
      suivi_stock_aliment_lignes: {
        Args: { p_site: string }
        Returns: {
          alerte: string
          aliment_id: string
          base: string
          conso_jour: number
          depuis: string
          dernier_inventaire: string
          derniere_entree: string
          entrees_kg: number
          jours_restants: number
          nom: string
          ordre: number
          prix_kg: number
          sorties_kg: number
          stock_kg: number
          valeur: number
        }[]
      }
      suivi_stock_viande: { Args: Record<PropertyKey, never>; Returns: Json }
      suivi_stock_viande_lignes: {
        Args: Record<PropertyKey, never>
        Returns: {
          alerte: string
          categorie: string
          depuis: string
          dernier_inventaire: string
          entrees_30j: number
          entrees_kg: number
          jours_restants: number
          morceau_id: string
          nom: string
          ordre: number
          prix_kg: number
          sorties_30j: number
          sorties_jour: number
          sorties_kg: number
          stock_kg: number
          valeur: number
          ventes_30j: number
        }[]
      }
      suivi_stocks: { Args: Record<PropertyKey, never>; Returns: Json }
      suivi_verifier_chantier: {
        Args: {
          p_activite: string
          p_date_fin: string
          p_directeur: string
          p_nom: string
          p_sites: string[]
        }
        Returns: undefined
      }
      suivi_verifier_tache: {
        Args: {
          p_chantier: string
          p_echeance: string
          p_livrable: string
          p_nom: string
          p_responsable: string
        }
        Returns: undefined
      }
      suivi_voit_bovin: { Args: { p_bovin: string }; Returns: boolean }
      suivi_voit_chantier: { Args: { p_chantier: string }; Returns: boolean }
      suivi_voit_charges: { Args: Record<PropertyKey, never>; Returns: boolean }
      suivi_voit_elevage: { Args: Record<PropertyKey, never>; Returns: boolean }
      suivi_voit_lot: { Args: { p_lot: string }; Returns: boolean }
      suivi_voit_production: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      suivi_voit_profil: { Args: { p_profil: string }; Returns: boolean }
      suivi_voit_site: { Args: { p_site: string }; Returns: boolean }
      suivi_voit_stocks: { Args: Record<PropertyKey, never>; Returns: boolean }
      suivi_voit_tout: { Args: Record<PropertyKey, never>; Returns: boolean }
    }
    Enums: {
      suivi_blocage_statut: "ouvert" | "decide" | "leve"
      suivi_role: "chef_site" | "directeur" | "dg" | "president" | "ouvrier"
      suivi_tenable: "vert" | "orange" | "rouge"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      suivi_blocage_statut: ["ouvert", "decide", "leve"],
      suivi_role: ["chef_site", "directeur", "dg", "president", "ouvrier"],
      suivi_tenable: ["vert", "orange", "rouge"],
    },
  },
} as const
