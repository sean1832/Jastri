using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.IO;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

public sealed class DocumentViewModel: ViewModelBase, IDisposable
{
    private readonly Document _document;
    private readonly Dictionary<string, FieldViewModel> _fieldsByPointer = [];
    private bool _building;
    
    /// <summary>
    /// Builds the form for a document and starts listening for changes.
    /// </summary>
    /// <param name="document">The document to edit.</param>
    public DocumentViewModel(Document document)
    {
        _document = document;
        BuildFields();
        _document.Changed += OnDocumentChanged;
    }
    
    /// <summary>
    /// The fields shown in the form, in schema order.
    /// </summary>
    public ObservableCollection<FieldViewModel> Fields { get; } = [];
    
    /// <summary>
    /// The file name shown above the form.
    /// </summary>
    public string FileName
    {
        get
        {
            if (_document.FilePath is null)
                return "Untitled";
            return Path.GetFileName(_document.FilePath);
        }
    }
    
    /// <summary>
    /// Stops listening. Call this when the tab closes.
    /// </summary>
    public void Dispose()
    {
        _document.Changed -= OnDocumentChanged;
        
        // dispose all fields when disposable
        DisposeFields();
    }

    // ----------------HELPERS----------------
    private void DisposeFields()
    {
        foreach (FieldViewModel field in Fields)
        {
            if (field is IDisposable disposable)
                disposable.Dispose();
        }
    }
    
    private void BuildFields()
    {
        if (_building)
            return; // currently building, skip

        _building = true;
        try
        {
            DisposeFields();
            Fields.Clear();

            foreach (FieldSchema child in _document.Schema.Children)
            {
                if (child.Hidden || child.IsSeparator)
                    continue;

                string pointer = JsonPointer.Child("", child.Key);
                FieldViewModel? field = FieldFactory.Create(_document, child, pointer);
                if (field is null)
                    continue; // no widget yet, skip. form still show what it can edit
                field.RefreshError();
                Fields.Add(field);
            }
            IndexFields();
        }
        finally
        {
            _building = false;
        }
    }

    private void IndexFields()
    {
        _fieldsByPointer.Clear();
        foreach (FieldViewModel field in Fields)
        {
            Index(field); // recursive indexing 
        }
    }
    
    private void Index(FieldViewModel field)
    {
        _fieldsByPointer[field.Pointer] = field;
        foreach (FieldViewModel child in field.Children)
        {
            Index(child); // recursive
        }
    }

    private void OnDocumentChanged(DocumentChange change)
    {
        if (change.Target == EditTarget.Schema)
        {
            BuildFields();
            return;
        }

        if (!_fieldsByPointer.TryGetValue(change.Pointer, out FieldViewModel? field))
        {
            BuildFields();
            return;
        }

        field.RefreshValue();
        field.RefreshError();

        // a container just rebuilt its children, so the map points at fields that are gone
        if (field is GroupFieldViewModel)
        {
            IndexFields();
        }
        
        // a container just rebuilt its children, so the map points at fields that are gone
        if (field is GroupFieldViewModel or ListFieldViewModel)
        {
            IndexFields();
        }
    }
}