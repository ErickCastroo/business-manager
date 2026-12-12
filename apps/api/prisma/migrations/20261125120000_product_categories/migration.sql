BEGIN TRY
BEGIN TRAN;

CREATE TABLE [dbo].[ProductCategories] (
    [ProductCategoryId] BIGINT NOT NULL IDENTITY(1,1),
    [BusinessId] BIGINT NOT NULL,
    [ParentCategoryId] BIGINT,
    [Name] NVARCHAR(100) NOT NULL,
    [IsActive] BIT NOT NULL CONSTRAINT [ProductCategories_IsActive_df] DEFAULT 1,
    CONSTRAINT [ProductCategories_pkey] PRIMARY KEY CLUSTERED ([ProductCategoryId]),
    CONSTRAINT [UQ_ProductCategories_BusinessId_Name] UNIQUE NONCLUSTERED ([BusinessId], [Name]),
    CONSTRAINT [AK_ProductCategories_BusinessId_ProductCategoryId] UNIQUE NONCLUSTERED ([BusinessId], [ProductCategoryId]),
    CONSTRAINT [ProductCategories_BusinessId_fkey]
        FOREIGN KEY ([BusinessId]) REFERENCES [dbo].[Businesses]([BusinessId]) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT [ProductCategories_BusinessId_ParentCategoryId_fkey]
        FOREIGN KEY ([BusinessId], [ParentCategoryId]) REFERENCES [dbo].[ProductCategories]([BusinessId], [ProductCategoryId]) ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE NONCLUSTERED INDEX [IX_ProductCategories_BusinessId_ParentCategoryId]
ON [dbo].[ProductCategories]([BusinessId], [ParentCategoryId]);

COMMIT TRAN;
END TRY
BEGIN CATCH
IF @@TRANCOUNT > 0 ROLLBACK TRAN;
THROW;
END CATCH
