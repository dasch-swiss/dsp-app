import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ApiResponseError, Cardinality, IHasProperty, ReadOntology } from '@dasch-swiss/dsp-js';
import { ListApiService } from '@dasch-swiss/vre/3rd-party-services/api';
import { DspApiConnectionToken } from '@dasch-swiss/vre/core/config';
import { ProjectPageService } from '@dasch-swiss/vre/pages/project/project';
import { LocalizationService, OntologyService } from '@dasch-swiss/vre/shared/app-helper-services';
import { NotificationService } from '@dasch-swiss/vre/ui/notification';
import { DialogService } from '@dasch-swiss/vre/ui/ui';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, EMPTY, firstValueFrom, of, throwError } from 'rxjs';
import { DataModelEditorService } from './data-model-editor.service';

const ONTO = 'http://api.test/ontology/0854/daschland/v2';
const CLASS = `${ONTO}#StoryChapter`;
const HAS_NAME = `${ONTO}#hasName`;
const LINK = `${ONTO}#linkToLocation`;
const LINK_VALUE = `${ONTO}#linkToLocationValue`;

const own = (propertyIndex: string, cardinality: Cardinality, guiOrder: number): IHasProperty => ({
  propertyIndex,
  cardinality,
  guiOrder,
  isInherited: false,
});

/** StoryChapter as the API reads it: a link property arrives with its link value property, both as the class's own. */
const storyChapterOntology = () =>
  ({
    id: ONTO,
    lastModificationDate: '2026-12-08T10:42:56.172976824Z',
    classes: {
      [CLASS]: {
        id: CLASS,
        label: 'Story chapter',
        propertiesList: [
          own(HAS_NAME, Cardinality._0_1, 1),
          own(LINK, Cardinality._0_n, 2),
          own(LINK_VALUE, Cardinality._0_n, 2),
        ],
      },
    },
    properties: {
      [HAS_NAME]: { id: HAS_NAME, label: 'Name', isLinkValueProperty: false },
      [LINK]: { id: LINK, label: 'Location', isLinkValueProperty: false },
      [LINK_VALUE]: { id: LINK_VALUE, label: 'Location', isLinkValueProperty: true },
    },
  }) as unknown as ReadOntology;

/** A 400 as dsp-js hands it on. */
const badRequest = () =>
  Object.assign(Object.create(ApiResponseError.prototype), { status: 400, url: '/v2/ontologies/cardinalities' });

describe('DataModelEditorService.setCardinality', () => {
  let replaceCardinalityOfResourceClass: jest.Mock;
  let errorHandler: { handleError: jest.Mock };

  beforeEach(() => {
    replaceCardinalityOfResourceClass = jest.fn().mockReturnValue(of({}));
    errorHandler = { handleError: jest.fn() };
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    TestBed.configureTestingModule({
      providers: [
        DataModelEditorService,
        { provide: DspApiConnectionToken, useValue: { v2: { onto: { replaceCardinalityOfResourceClass } } } },
        { provide: ErrorHandler, useValue: errorHandler },
        // The user confirms the dialog.
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(true) }) } },
        { provide: MatSnackBar, useValue: { open: () => ({ onAction: () => EMPTY }) } },
        {
          provide: ProjectPageService,
          useValue: { currentProject$: of({ id: 'project' }), ontologies$: of([storyChapterOntology()]) },
        },
        { provide: ListApiService, useValue: { listInProject: () => of({ lists: [] }) } },
        {
          provide: LocalizationService,
          useValue: { currentLanguage: 'en', currentLanguage$: new BehaviorSubject('en') },
        },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: NotificationService, useValue: { openSnackBar: jest.fn() } },
        { provide: OntologyService, useValue: {} },
        { provide: DialogService, useValue: {} },
      ],
    });
  });

  it('leaves link value properties out of the cardinalities it sends, as the API refuses them', async () => {
    const saved = await firstValueFrom(
      TestBed.inject(DataModelEditorService).setCardinality(CLASS, HAS_NAME, Cardinality._0_n)
    );

    expect(saved).toBe(true);
    const sent: IHasProperty[] = replaceCardinalityOfResourceClass.mock.calls[0][0].entity.cardinalities;
    expect(sent.map(p => [p.propertyIndex, p.cardinality])).toEqual([
      [HAS_NAME, Cardinality._0_n],
      [LINK, Cardinality._0_n],
    ]);
  });

  it("hands the API's refusal to the error handler, which shows its reason, and reports the save as failed", async () => {
    const refusal = badRequest();
    replaceCardinalityOfResourceClass.mockReturnValue(throwError(() => refusal));

    const saved = await firstValueFrom(
      TestBed.inject(DataModelEditorService).setCardinality(CLASS, HAS_NAME, Cardinality._0_n)
    );

    expect(saved).toBe(false);
    expect(errorHandler.handleError).toHaveBeenCalledWith(refusal);
  });
});
